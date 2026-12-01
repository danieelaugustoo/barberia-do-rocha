import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as s from "../../src/shared/db/schema";

export type SeedDb = NodePgDatabase<typeof s>;

// Ids fixos (v7 válidos, mas escolhidos à mão) tornam o seed idempotente por upsert.
export const BASE_IDS = {
  service: "01000000-0000-7000-8000-000000000001",
  barber: "01000000-0000-7000-8000-000000000002",
  ruleDefault: "01000000-0000-7000-8000-000000000003",
  ruleDecember: "01000000-0000-7000-8000-000000000004",
} as const;

/**
 * Dados essenciais de qualquer ambiente (03, 3.9). Idempotente e NUNCA sobrescreve o que o dono
 * já alterou (onConflictDoNothing). Não cria agenda: o André abre a primeira semana pelo painel.
 */
export async function seedBase(db: SeedDb): Promise<void> {
  await db.insert(s.settings).values({ id: 1 }).onConflictDoNothing();
  await db
    .insert(s.services)
    .values({ id: BASE_IDS.service, name: "Corte + barba + sobrancelha", durationMinutes: 50 })
    .onConflictDoNothing();
  await db
    .insert(s.priceRules)
    .values([
      {
        id: BASE_IDS.ruleDefault,
        serviceId: BASE_IDS.service,
        label: "Padrão",
        priceCents: 2500,
        planAllowed: true,
        priority: 0,
      },
      {
        id: BASE_IDS.ruleDecember,
        serviceId: BASE_IDS.service,
        label: "Dezembro",
        priceCents: 3500,
        planAllowed: false,
        priority: 10,
        recurringMonth: 12,
      },
    ])
    .onConflictDoNothing();
  await db
    .insert(s.barbers)
    .values({ id: BASE_IDS.barber, displayName: "André Rocha" })
    .onConflictDoNothing();
}
