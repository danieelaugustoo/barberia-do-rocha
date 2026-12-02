import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { recordAudit } from "@/modules/audit";
import * as s from "@/shared/db/schema";
import { DomainError } from "@/shared/errors";
import { normalizeEmail } from "../domain/email";
import type { StaffRole } from "../domain/session-types";

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const PASSWORD_LENGTH = 24;
const STAFF_ROLES: readonly string[] = ["ADMIN", "BARBER"];
// Maior múltiplo de 62 dentro de 256: bytes acima disso são descartados (sem viés de módulo).
const LIMIT = 256 - (256 % ALPHABET.length);

export type StaffBootstrapDeps = {
  db: NodePgDatabase<typeof s>;
  /** O hash do próprio Better Auth (`better-auth/crypto`), para ele aceitar o login. */
  hashPassword: (plain: string) => Promise<string>;
  /** Bytes aleatórios do sistema (`crypto.getRandomValues`/`randomBytes`). */
  random: (bytes: number) => Uint8Array;
  hmacSecret: string;
};

function bootstrapPassword(random: StaffBootstrapDeps["random"]): string {
  let out = "";
  while (out.length < PASSWORD_LENGTH) {
    for (const byte of random(PASSWORD_LENGTH * 2)) {
      if (byte < LIMIT && out.length < PASSWORD_LENGTH) out += ALPHABET[byte % ALPHABET.length];
    }
  }
  return out;
}

const isUniqueViolation = (e: unknown) =>
  (e as { code?: string; cause?: { code?: string } }).cause?.code === "23505" ||
  (e as { code?: string }).code === "23505";

/**
 * Cria admin ou barbeiro. É o ÚNICO caminho para criar funcionário (nunca um endpoint): o papel
 * não vem do navegador (05, 5.3). A senha provisória só existe no retorno; no banco fica o hash.
 * `must_change_password` obriga a trocar no primeiro acesso, e a inscrição (TOTP + passkey) é
 * exigida pela camada de sessão.
 */
export async function createStaffUser(
  deps: StaffBootstrapDeps,
  input: { email: string; name: string; role: StaffRole },
): Promise<{ userId: string; bootstrapPassword: string }> {
  if (!STAFF_ROLES.includes(input.role)) throw new DomainError("VALIDATION_FAILED");
  const email = normalizeEmail(input.email);
  const [existing] = await deps.db
    .select({ id: s.user.id })
    .from(s.user)
    .where(eq(s.user.email, email));
  if (existing) throw new DomainError("VALIDATION_FAILED");

  const password = bootstrapPassword(deps.random);
  const hash = await deps.hashPassword(password);
  const userId = crypto.randomUUID();
  const now = new Date();
  try {
    await deps.db.transaction(async (tx) => {
      await tx.insert(s.user).values({
        id: userId,
        name: input.name.trim(),
        email,
        emailVerified: true,
        role: input.role,
        status: "ACTIVE",
        mustChangePassword: true,
        profileCompletedAt: now,
      });
      await tx.insert(s.account).values({
        id: crypto.randomUUID(),
        userId,
        accountId: userId,
        providerId: "credential",
        password: hash,
      });
      await recordAudit(
        tx,
        {
          actorId: null,
          actorKind: "SYSTEM",
          action: "staff.created",
          entity: "user",
          entityId: userId,
          after: { role: input.role },
        },
        { hmacSecret: deps.hmacSecret },
      );
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new DomainError("VALIDATION_FAILED"); // corrida no e-mail
    throw error;
  }
  return { userId, bootstrapPassword: password };
}
