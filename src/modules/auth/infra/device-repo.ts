import { and, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as s from "@/shared/db/schema";

type Db = NodePgDatabase<typeof s>;

/** FIRST: nenhum dispositivo conhecido ainda (não alerta); NEW: dispositivo novo; KNOWN: já visto. */
export type DeviceSighting = "FIRST" | "NEW" | "KNOWN";

export interface DeviceRepo {
  /** Registra o dispositivo (ou atualiza `last_seen_at`) numa transação e diz o que era. */
  register(input: {
    userId: string;
    fingerprint: string;
    label: string;
    now: Date;
  }): Promise<DeviceSighting>;
  /** Funcionário (ou cliente) pelo e-mail já normalizado; só o que o evento precisa. */
  findUserByEmail(
    email: string,
  ): Promise<{ id: string; role: "CLIENT" | "BARBER" | "ADMIN"; email: string } | null>;
  loadUser(userId: string): Promise<{
    id: string;
    role: "CLIENT" | "BARBER" | "ADMIN";
    email: string;
    twoFactorEnabled: boolean;
  } | null>;
  /** Senha provisória trocada: o funcionário deixa de ser forçado a trocar. */
  clearMustChangePassword(userId: string): Promise<void>;
}

export function createDeviceRepo(db: Db): DeviceRepo {
  return {
    async register({ userId, fingerprint, label, now }) {
      return db.transaction(async (tx) => {
        // Trava a linha do usuário: dois logins simultâneos do mesmo funcionário não disputam o
        // "primeiro dispositivo".
        await tx.execute(sql`SELECT 1 FROM "user" WHERE id = ${userId} FOR UPDATE`);
        const [existing] = await tx
          .select({ fingerprint: s.knownDevices.fingerprint })
          .from(s.knownDevices)
          .where(
            and(eq(s.knownDevices.userId, userId), eq(s.knownDevices.fingerprint, fingerprint)),
          );
        if (existing) {
          await tx
            .update(s.knownDevices)
            .set({ lastSeenAt: now })
            .where(
              and(eq(s.knownDevices.userId, userId), eq(s.knownDevices.fingerprint, fingerprint)),
            );
          return "KNOWN";
        }
        const [{ n } = { n: 0 }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(s.knownDevices)
          .where(eq(s.knownDevices.userId, userId));
        await tx
          .insert(s.knownDevices)
          .values({ userId, fingerprint, label, firstSeenAt: now, lastSeenAt: now });
        return n === 0 ? "FIRST" : "NEW";
      });
    },
    async findUserByEmail(email) {
      const [row] = await db
        .select({ id: s.user.id, role: s.user.role, email: s.user.email })
        .from(s.user)
        .where(eq(s.user.email, email));
      return row ? { ...row, role: row.role as "CLIENT" | "BARBER" | "ADMIN" } : null;
    },
    async clearMustChangePassword(userId) {
      await db.update(s.user).set({ mustChangePassword: false }).where(eq(s.user.id, userId));
    },
    async loadUser(userId) {
      const [row] = await db
        .select({
          id: s.user.id,
          role: s.user.role,
          email: s.user.email,
          twoFactorEnabled: s.user.twoFactorEnabled,
        })
        .from(s.user)
        .where(eq(s.user.id, userId));
      return row
        ? {
            ...row,
            role: row.role as "CLIENT" | "BARBER" | "ADMIN",
            twoFactorEnabled: row.twoFactorEnabled === true,
          }
        : null;
    },
  };
}
