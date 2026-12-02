import { and, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as s from "@/shared/db/schema";
import type { ClientRepo } from "../application/complete-profile";

export function createClientRepo(db: NodePgDatabase<typeof s>): ClientRepo {
  return {
    async saveProfile(input, now) {
      // Nome, telefone e marketing podem ser corrigidos depois; a data de conclusão e o aceite dos
      // termos ficam com o PRIMEIRO valor (coalesce): reenviar o formulário não reescreve o aceite.
      const rows = await db
        .update(s.user)
        .set({
          name: input.name,
          phoneE164: input.phoneE164,
          marketingOptIn: input.marketingOptIn,
          profileCompletedAt: sql`coalesce(${s.user.profileCompletedAt}, ${now})`,
          termsAcceptedAt: sql`coalesce(${s.user.termsAcceptedAt}, ${now})`,
          termsVersion: sql`coalesce(${s.user.termsVersion}, ${input.termsVersion})`,
        })
        .where(and(eq(s.user.id, input.userId), eq(s.user.status, "ACTIVE")))
        .returning({ id: s.user.id });
      return rows.length === 1;
    },
  };
}
