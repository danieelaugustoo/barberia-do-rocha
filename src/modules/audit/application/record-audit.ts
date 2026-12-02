import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "@/shared/db/schema";
import { hmacHex } from "@/shared/http/hmac";
import { sanitizeForAudit } from "../domain/sanitize";

/** O banco ou uma transação: a auditoria entra na mesma transação da mudança que ela registra. */
export type AuditDb = Pick<NodePgDatabase<typeof schema>, "insert">;

export type AuditEntry = {
  actorId: string | null;
  actorKind: "CLIENT" | "ADMIN" | "BARBER" | "SYSTEM";
  action: string;
  entity: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  requestId?: string;
  ip?: string | null;
};

/**
 * Grava uma linha em `audit_log` (append-only). O IP nunca é gravado: só o HMAC dele (LGPD).
 * `before`/`after` passam por `sanitizeForAudit`.
 */
export async function recordAudit(
  db: AuditDb,
  entry: AuditEntry,
  deps: { hmacSecret: string },
): Promise<void> {
  await db.insert(schema.auditLog).values({
    actorId: entry.actorId,
    actorKind: entry.actorKind,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    before: sanitizeForAudit(entry.before) ?? null,
    after: sanitizeForAudit(entry.after) ?? null,
    requestId: entry.requestId ?? null,
    ipHash: entry.ip ? hmacHex(deps.hmacSecret, entry.ip) : null,
  });
}
