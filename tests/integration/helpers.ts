import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/shared/db/schema";
import { testDatabaseUrl } from "./test-database";

export const pool = new Pool({ connectionString: testDatabaseUrl(), max: 12 });
export const db = drizzle(pool, { schema });

const TABLES = [
  "audit_log",
  "email_outbox",
  "idempotency_keys",
  "appointments",
  "subscription_periods",
  "price_rules",
  "settings",
  "calendar_overrides",
  "time_off",
  "schedule_blocks",
  "services",
  "barbers",
  "known_devices",
  "two_factor",
  "passkey",
  "session",
  "account",
  "verification",
  '"user"',
];

export async function resetDb() {
  await pool.query(`TRUNCATE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`);
}

/** Código SQLSTATE do erro de uma operação que deve falhar (ou undefined se não falhou). */
export async function pgCode(op: Promise<unknown>): Promise<string | undefined> {
  try {
    await op;
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    return err.cause?.code ?? err.code;
  }
  return undefined;
}

export const SQLSTATE = {
  exclusion: "23P01",
  check: "23514",
  unique: "23505",
} as const;

/** Usuário, barbeiro, serviço e regra padrão mínimos para montar atendimentos. */
export async function seedBasics() {
  const [client] = await db
    .insert(schema.user)
    .values({ name: "Cliente Teste", email: "cliente@example.com", emailVerified: true })
    .returning();
  const [barber] = await db
    .insert(schema.barbers)
    .values({ displayName: "André Rocha" })
    .returning();
  const [service] = await db
    .insert(schema.services)
    .values({ name: "Corte + barba + sobrancelha", durationMinutes: 50 })
    .returning();
  const [rule] = await db
    .insert(schema.priceRules)
    .values({ serviceId: service!.id, label: "Padrão", priceCents: 2500, planAllowed: true })
    .returning();
  return { client: client!, barber: barber!, service: service!, rule: rule! };
}

export type Basics = Awaited<ReturnType<typeof seedBasics>>;

export function appointmentValues(b: Basics, startIso: string, endIso: string, over = {}) {
  return {
    clientId: b.client.id,
    barberId: b.barber.id,
    serviceId: b.service.id,
    startsAt: new Date(startIso),
    endsAt: new Date(endIso),
    paymentKind: "SINGLE" as const,
    priceCents: 2500,
    priceRuleId: b.rule.id,
    createdByKind: "CLIENT" as const,
    ...over,
  };
}

/** Roda `fn` com os privilégios de um papel do app (SET ROLE no superusuário de teste). */
export async function asRole<T>(
  role: string,
  fn: (c: import("pg").Client) => Promise<T>,
): Promise<T> {
  const { Client } = await import("pg");
  const c = new Client({ connectionString: testDatabaseUrl() });
  await c.connect();
  try {
    await c.query(`SET ROLE ${role}`);
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** SQLSTATE do erro de uma consulta que deve falhar (undefined se não falhou). */
export async function sqlCode(
  c: import("pg").Client,
  text: string,
  params: unknown[] = [],
): Promise<string | undefined> {
  try {
    await c.query(text, params);
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return undefined;
}
