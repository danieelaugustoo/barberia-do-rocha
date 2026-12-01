import { fakerPT_BR as faker } from "@faker-js/faker";
import { count, eq, like } from "drizzle-orm";
import { dayStatus, type CalendarOverride } from "../../src/modules/calendar";
import { quote, type PlanPeriod, type PriceRule } from "../../src/modules/pricing";
import { availableSlots } from "../../src/modules/scheduling";
import { canActivatePeriod } from "../../src/modules/subscriptions";
import * as s from "../../src/shared/db/schema";
import { addDays, localToUtc, toLocalDate } from "../../src/shared/time";
import { BASE_IDS, seedBase, type SeedDb } from "./base";

/** Dados falsos só entram em banco local ou num host de preview listado explicitamente. */
export function assertDevSeedAllowed(databaseUrl: string, allowedHosts: string[] = []): void {
  const host = new URL(databaseUrl).hostname;
  if (!["localhost", "127.0.0.1", ...allowedHosts].includes(host)) {
    throw new Error(
      `Recusado: dados falsos só vão para banco local ou de preview (host: ${host}).`,
    );
  }
}

const DUE_DAY = 10;
const MINUTE = 60_000;
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;

type Period = PlanPeriod & { clientId: string };

const toPriceRule = (r: typeof s.priceRules.$inferSelect): PriceRule => ({
  id: r.id,
  priceCents: r.priceCents,
  planAllowed: r.planAllowed,
  priority: r.priority,
  startsOn: r.startsOn,
  endsOn: r.endsOn,
  recurringMonth: r.recurringMonth,
  active: r.active,
  createdAt: r.createdAt,
});

/** ~30 clientes falsos, 2 semanas de agenda, planos pagos/aguardando/em atraso e atendimentos. */
export async function seedDev(
  db: SeedDb,
  opts: { now: Date; databaseUrl?: string; allowedHosts?: string[] },
): Promise<void> {
  assertDevSeedAllowed(opts.databaseUrl ?? process.env.DATABASE_URL ?? "", opts.allowedHosts);
  await seedBase(db);
  const [{ n: existing } = { n: 0 }] = await db.select({ n: count() }).from(s.appointments);
  if (existing > 0) return; // já semeado

  faker.seed(42);
  const { now } = opts;
  const today = toLocalDate(now);

  await db
    .insert(s.user)
    .values(
      Array.from({ length: 30 }, (_, i) => ({
        name: faker.person.fullName(),
        email: `cliente${String(i + 1).padStart(2, "0")}@example.com`,
        emailVerified: true,
        phoneE164: `+55119${faker.string.numeric(8)}`,
        profileCompletedAt: now,
        termsAcceptedAt: now,
        termsVersion: "2026-12",
      })),
    )
    .onConflictDoNothing();
  const clients = (
    await db.select().from(s.user).where(like(s.user.email, "cliente%@example.com"))
  ).sort((a, b) => a.email.localeCompare(b.email));

  // Exceção de calendário: fecha um dia comum daqui a ~10 dias.
  const overrides: CalendarOverride[] = [];
  for (let d = 9; d < 14 && overrides.length === 0; d++) {
    const date = addDays(today, d);
    if (!dayStatus(date, [], [0]).closed)
      overrides.push({ date, kind: "CLOSE_DAY", reason: "Dia de folga (seed)" });
  }
  await db.insert(s.calendarOverrides).values(overrides);

  // Agenda aberta pelo "barbeiro" nas próximas 2 semanas, sem domingo nem feriado.
  const blockRows = [];
  for (let d = 0; d < 14; d++) {
    const date = addDays(today, d);
    if (dayStatus(date, overrides, [0]).closed) continue;
    blockRows.push(
      { barberId: BASE_IDS.barber, date, startTime: "09:00", endTime: "12:00" },
      { barberId: BASE_IDS.barber, date, startTime: "14:00", endTime: "19:00" },
    );
  }
  await db.insert(s.scheduleBlocks).values(blockRows);

  // Planos: 3 pagos e 2 aguardando no mês atual; 1 em atraso (mês anterior ainda sem pagamento).
  const rules: PriceRule[] = (await db.select().from(s.priceRules)).map(toPriceRule);
  const thisMonth = monthStart(today);
  const lastMonth = monthStart(addDays(thisMonth, -1));
  const wanted: { client: number; month: string; status: PlanPeriod["status"] }[] = [
    { client: 0, month: thisMonth, status: "PAID" },
    { client: 1, month: thisMonth, status: "PAID" },
    { client: 2, month: thisMonth, status: "PAID" },
    { client: 3, month: thisMonth, status: "AWAITING_PAYMENT" },
    { client: 4, month: thisMonth, status: "AWAITING_PAYMENT" },
    { client: 5, month: lastMonth, status: "AWAITING_PAYMENT" },
  ];
  const periods: Period[] = [];
  for (const w of wanted) {
    if (!canActivatePeriod(w.month, rules).ok) continue;
    const [row] = await db
      .insert(s.subscriptionPeriods)
      .values({
        userId: clients[w.client]!.id,
        month: w.month,
        status: w.status,
        priceCents: 8500,
        creditsTotal: 4,
        activatedAt: now,
        paidAt: w.status === "PAID" ? now : null,
      })
      .returning();
    periods.push({
      id: row!.id,
      month: w.month,
      status: w.status,
      creditsTotal: 4,
      creditsUsed: 0,
      clientId: row!.userId,
    });
  }

  const periodFor = (clientId: string, date: string) =>
    periods.find((p) => p.clientId === clientId && p.month === monthStart(date)) ?? null;

  const rows: (typeof s.appointments.$inferInsert)[] = [];
  const add = (
    clientIdx: number,
    startsAt: Date,
    over: Partial<typeof s.appointments.$inferInsert> = {},
  ) => {
    const client = clients[clientIdx % clients.length]!;
    const period = periodFor(client.id, toLocalDate(startsAt));
    const q = quote({ startsAt, rules, period, planPaymentDueDay: DUE_DAY });
    if (q.kind === "PLAN_CREDIT" && period) period.creditsUsed += 1;
    rows.push({
      clientId: client.id,
      barberId: BASE_IDS.barber,
      serviceId: BASE_IDS.service,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 50 * MINUTE),
      paymentKind: q.kind,
      priceCents: q.priceCents,
      priceRuleId: q.priceRuleId,
      subscriptionPeriodId: q.kind === "PLAN_CREDIT" ? q.subscriptionPeriodId : null,
      createdByKind: "CLIENT",
      ...over,
    });
    return q;
  };

  // Passado: 12 dias de atendimentos concluídos (avulsos ficam pagos ou pendentes).
  let past = 0;
  for (let d = 1; d <= 12; d++) {
    const date = addDays(today, -d);
    if (dayStatus(date, overrides, [0]).closed) continue;
    const startsAt = localToUtc(date, "10:00");
    const client = (past * 4) % clients.length;
    const q = add(client, startsAt, { status: "COMPLETED", statusChangedAt: startsAt });
    const last = rows[rows.length - 1]!;
    last.paymentStatus =
      q.kind === "SINGLE" ? (past % 3 === 0 ? "PENDING" : "PAID") : "NOT_APPLICABLE";
    past++;
  }
  // Futuro: o primeiro horário livre de cada um dos próximos 10 dias; 2 viram cancelados.
  let future = 0;
  for (let d = 0; d < 10 && future < 10; d++) {
    const date = addDays(today, d);
    const slots = availableSlots({
      date,
      barberId: BASE_IDS.barber,
      blocks: [
        { startTime: "09:00", endTime: "12:00" },
        { startTime: "14:00", endTime: "19:00" },
      ],
      busy: [],
      dayClosed: dayStatus(date, overrides, [0]).closed,
      now,
      settings: {
        serviceDurationMinutes: 50,
        slotStepMinutes: 50,
        minLeadMinutes: 120,
        maxAdvanceDays: 30,
      },
    });
    const slot = slots[1];
    if (!slot) continue;
    const cancelled = future === 3 || future === 7;
    add(
      future * 3 + 1,
      slot.startsAt,
      cancelled
        ? { status: "CANCELLED", cancelledAt: now, cancelReason: "Cliente cancelou (seed)" }
        : {},
    );
    if (cancelled) {
      const last = rows[rows.length - 1]!;
      if (last.paymentKind === "PLAN_CREDIT") {
        const p = periods.find((x) => x.id === last.subscriptionPeriodId);
        if (p) p.creditsUsed -= 1;
      }
    }
    future++;
  }

  await db.insert(s.appointments).values(rows);
  for (const p of periods) {
    await db
      .update(s.subscriptionPeriods)
      .set({ creditsUsed: p.creditsUsed })
      .where(eq(s.subscriptionPeriods.id, p.id));
  }
}
