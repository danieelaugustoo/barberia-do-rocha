import { and, eq, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as s from "@/shared/db/schema";
import type { Role } from "../domain/session-types";

type Db = NodePgDatabase<typeof s>;

export type SessionUserRow = {
  id: string;
  email: string;
  name: string;
  role: Role;
  status: "ACTIVE" | "BLOCKED" | "ANONYMIZED";
  profileCompletedAt: Date | null;
  twoFactorEnabled: boolean;
  mustChangePassword: boolean;
  passkeyCount: number;
};

export type SessionRow = {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  maxExpiresAt: Date | null;
};

export interface SessionRepo {
  loadUser(userId: string): Promise<SessionUserRow | null>;
  loadSession(sessionId: string): Promise<SessionRow | null>;
  updateExpiry(sessionId: string, expiresAt: Date): Promise<void>;
  /** Grava `last_activity_at` só se passou mais de 1 dia desde a última gravação. */
  touchActivity(userId: string, now: Date): Promise<void>;
  revokeSession(sessionId: string): Promise<void>;
  revokeAllSessions(userId: string): Promise<void>;
  /** Encerra todas as sessões do usuário, menos a indicada. Devolve quantas encerrou. */
  revokeOtherSessions(userId: string, keepSessionId: string): Promise<number>;
}

const DAY_MS = 86_400_000;

export function createSessionRepo(db: Db): SessionRepo {
  return {
    async loadUser(userId) {
      const [row] = await db
        .select({
          id: s.user.id,
          email: s.user.email,
          name: s.user.name,
          role: s.user.role,
          status: s.user.status,
          profileCompletedAt: s.user.profileCompletedAt,
          twoFactorEnabled: s.user.twoFactorEnabled,
          mustChangePassword: s.user.mustChangePassword,
          // "user"."id" explícito: num select de uma tabela só o Drizzle omite o prefixo e o `id`
          // cairia na tabela passkey (comparação errada, sempre 0).
          passkeyCount: sql<number>`(SELECT count(*)::int FROM ${s.passkey} WHERE ${s.passkey.userId} = "user"."id")`,
        })
        .from(s.user)
        .where(eq(s.user.id, userId));
      return row ? { ...row, twoFactorEnabled: row.twoFactorEnabled === true } : null;
    },

    async loadSession(sessionId) {
      const [row] = await db
        .select({
          id: s.session.id,
          userId: s.session.userId,
          createdAt: s.session.createdAt,
          expiresAt: s.session.expiresAt,
          maxExpiresAt: s.session.maxExpiresAt,
        })
        .from(s.session)
        .where(eq(s.session.id, sessionId));
      return row ?? null;
    },

    async updateExpiry(sessionId, expiresAt) {
      await db.update(s.session).set({ expiresAt }).where(eq(s.session.id, sessionId));
    },

    async touchActivity(userId, now) {
      await db
        .update(s.user)
        .set({ lastActivityAt: now })
        .where(
          and(
            eq(s.user.id, userId),
            or(
              isNull(s.user.lastActivityAt),
              lt(s.user.lastActivityAt, new Date(now.getTime() - DAY_MS)),
            ),
          ),
        );
    },

    async revokeSession(sessionId) {
      await db.delete(s.session).where(eq(s.session.id, sessionId));
    },

    async revokeAllSessions(userId) {
      await db.delete(s.session).where(eq(s.session.userId, userId));
    },

    async revokeOtherSessions(userId, keepSessionId) {
      const rows = await db
        .delete(s.session)
        .where(and(eq(s.session.userId, userId), ne(s.session.id, keepSessionId)))
        .returning({ id: s.session.id });
      return rows.length;
    },
  };
}
