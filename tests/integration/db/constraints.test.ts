import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as s from "@/shared/db/schema";
import {
  appointmentValues,
  db,
  pgCode,
  pool,
  resetDb,
  seedBasics,
  SQLSTATE,
  type Basics,
} from "../helpers";

let b: Basics;
beforeEach(async () => {
  await resetDb();
  b = await seedBasics();
});

const appt = (start: string, end: string, over = {}) =>
  db.insert(s.appointments).values(appointmentValues(b, start, end, over));
const CANCELLED = { status: "CANCELLED" as const, cancelledAt: new Date("2027-01-19T00:00:00Z") };

describe("atendimentos: nunca dois no mesmo horário", () => {
  it("caso 28: sobreposição no mesmo barbeiro é recusada (23P01)", async () => {
    await appt("2027-01-19T13:00:00Z", "2027-01-19T13:50:00Z");
    expect(await pgCode(appt("2027-01-19T13:40:00Z", "2027-01-19T14:30:00Z"))).toBe(
      SQLSTATE.exclusion,
    );
  });

  it("horários colados (termina 13:50, começa 13:50) convivem", async () => {
    await appt("2027-01-19T13:00:00Z", "2027-01-19T13:50:00Z");
    expect(await pgCode(appt("2027-01-19T13:50:00Z", "2027-01-19T14:40:00Z"))).toBeUndefined();
  });

  it("se o primeiro está cancelado, o horário volta a ficar livre", async () => {
    await appt("2027-01-19T13:00:00Z", "2027-01-19T13:50:00Z", CANCELLED);
    expect(await pgCode(appt("2027-01-19T13:00:00Z", "2027-01-19T13:50:00Z"))).toBeUndefined();
  });

  it("outro barbeiro pode ter o mesmo horário", async () => {
    const [other] = await db.insert(s.barbers).values({ displayName: "Funcionário" }).returning();
    await appt("2027-01-19T13:00:00Z", "2027-01-19T13:50:00Z");
    expect(
      await pgCode(appt("2027-01-19T13:00:00Z", "2027-01-19T13:50:00Z", { barberId: other!.id })),
    ).toBeUndefined();
  });

  it("caso 28 (concorrência): 10 inserções simultâneas no mesmo horário criam exatamente 1", async () => {
    const insert = () =>
      pool.query(
        `INSERT INTO appointments (client_id, barber_id, service_id, starts_at, ends_at, payment_kind, price_cents, price_rule_id, created_by_kind)
         VALUES ($1, $2, $3, '2027-01-19T13:00:00Z', '2027-01-19T13:50:00Z', 'SINGLE', 2500, $4, 'CLIENT')`,
        [b.client.id, b.barber.id, b.service.id, b.rule.id],
      );
    const results = await Promise.allSettled(Array.from({ length: 10 }, insert));
    const rejected = results.filter((r) => r.status === "rejected");
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    expect(
      rejected.every((r) => (r as PromiseRejectedResult).reason.code === SQLSTATE.exclusion),
    ).toBe(true);
  });
});

describe("créditos do plano", () => {
  async function period(creditsUsed = 3) {
    const [p] = await db
      .insert(s.subscriptionPeriods)
      .values({
        userId: b.client.id,
        month: "2027-01-01",
        status: "PAID",
        priceCents: 8500,
        creditsTotal: 4,
        creditsUsed,
      })
      .returning();
    return p!;
  }

  it("caso 27 (concorrência): 2 consumos simultâneos do último crédito, só 1 passa", async () => {
    const p = await period(3);
    const consume = () =>
      pool.query(
        `UPDATE subscription_periods SET credits_used = credits_used + 1
          WHERE id = $1 AND status IN ('AWAITING_PAYMENT', 'PAID') AND credits_used < credits_total RETURNING id`,
        [p.id],
      );
    const results = await Promise.all([consume(), consume()]);
    expect(results.reduce((n, r) => n + (r.rowCount ?? 0), 0)).toBe(1);
    const [after] = await db
      .select()
      .from(s.subscriptionPeriods)
      .where(eq(s.subscriptionPeriods.id, p.id));
    expect(after?.creditsUsed).toBe(4);
  });

  it("a trava do banco impede passar do total mesmo sem a condição do UPDATE", async () => {
    const p = await period(4);
    expect(
      await pgCode(
        db
          .update(s.subscriptionPeriods)
          .set({ creditsUsed: 5 })
          .where(eq(s.subscriptionPeriods.id, p.id)),
      ),
    ).toBe(SQLSTATE.check);
  });

  it("mês precisa ser o dia 1 e há um período por cliente e mês", async () => {
    expect(
      await pgCode(
        db.insert(s.subscriptionPeriods).values({
          userId: b.client.id,
          month: "2027-01-15",
          status: "PAID",
          priceCents: 8500,
          creditsTotal: 4,
        }),
      ),
    ).toBe(SQLSTATE.check);
    await period(0);
    expect(await pgCode(period(0))).toBe(SQLSTATE.unique);
  });
});

describe("atendimentos: coerência de preço, plano e pagamento", () => {
  const start = "2027-01-19T13:00:00Z";
  const end = "2027-01-19T13:50:00Z";
  async function periodId() {
    const [p] = await db
      .insert(s.subscriptionPeriods)
      .values({
        userId: b.client.id,
        month: "2027-01-01",
        status: "PAID",
        priceCents: 8500,
        creditsTotal: 4,
      })
      .returning();
    return p!.id;
  }

  it("crédito do plano exige período; avulso não pode ter período", async () => {
    expect(await pgCode(appt(start, end, { paymentKind: "PLAN_CREDIT", priceCents: 0 }))).toBe(
      SQLSTATE.check,
    );
    expect(await pgCode(appt(start, end, { subscriptionPeriodId: await periodId() }))).toBe(
      SQLSTATE.check,
    );
  });

  it("crédito do plano custa zero", async () => {
    const plan = { paymentKind: "PLAN_CREDIT" as const, subscriptionPeriodId: await periodId() };
    expect(await pgCode(appt(start, end, { ...plan, priceCents: 2500 }))).toBe(SQLSTATE.check);
    expect(await pgCode(appt(start, end, { ...plan, priceCents: 0 }))).toBeUndefined();
  });

  it("pagamento só existe em avulso concluído", async () => {
    const plan = { paymentKind: "PLAN_CREDIT" as const, priceCents: 0 };
    expect(
      await pgCode(
        appt(start, end, {
          ...plan,
          subscriptionPeriodId: await periodId(),
          status: "COMPLETED",
          paymentStatus: "PAID",
        }),
      ),
    ).toBe(SQLSTATE.check);
    expect(await pgCode(appt(start, end, { paymentStatus: "PAID" }))).toBe(SQLSTATE.check); // avulso ainda confirmado
    expect(
      await pgCode(appt(start, end, { status: "COMPLETED", paymentStatus: "PAID" })),
    ).toBeUndefined();
  });

  it("cancelado precisa de cancelled_at e vice-versa; fim depois do início; preço não negativo", async () => {
    expect(await pgCode(appt(start, end, { status: "CANCELLED" }))).toBe(SQLSTATE.check);
    expect(await pgCode(appt(start, end, { cancelledAt: new Date() }))).toBe(SQLSTATE.check);
    expect(await pgCode(appt(end, start))).toBe(SQLSTATE.check);
    expect(await pgCode(appt(start, end, { priceCents: -1 }))).toBe(SQLSTATE.check);
  });
});

describe("agenda da semana", () => {
  const block = (date: string, from: string, to: string, barberId = b.barber.id) =>
    db.insert(s.scheduleBlocks).values({ barberId, date, startTime: from, endTime: to });

  it("períodos sobrepostos no mesmo dia e barbeiro são recusados; colados convivem", async () => {
    await block("2027-01-19", "09:00", "12:00");
    expect(await pgCode(block("2027-01-19", "11:00", "13:00"))).toBe(SQLSTATE.exclusion);
    expect(await pgCode(block("2027-01-19", "12:00", "14:00"))).toBeUndefined();
  });

  it("mesmo horário em outro dia ou em outro barbeiro é permitido", async () => {
    const [other] = await db.insert(s.barbers).values({ displayName: "Funcionário" }).returning();
    await block("2027-01-19", "09:00", "12:00");
    expect(await pgCode(block("2027-01-20", "09:00", "12:00"))).toBeUndefined();
    expect(await pgCode(block("2027-01-19", "09:00", "12:00", other!.id))).toBeUndefined();
  });

  it("fim precisa ser depois do início", async () => {
    expect(await pgCode(block("2027-01-19", "12:00", "09:00"))).toBe(SQLSTATE.check);
  });

  it("exceção de calendário: uma por data", async () => {
    const exception = () =>
      db
        .insert(s.calendarOverrides)
        .values({ date: "2027-01-20", kind: "CLOSE_DAY", reason: "Viagem" });
    await exception();
    expect(await pgCode(exception())).toBe(SQLSTATE.unique);
  });
});

describe("regras de preço", () => {
  const rule = (over = {}) =>
    db.insert(s.priceRules).values({
      serviceId: b.service.id,
      label: "x",
      priceCents: 3000,
      planAllowed: true,
      ...over,
    });

  it("só uma regra padrão ativa por serviço", async () => {
    expect(await pgCode(rule())).toBe(SQLSTATE.unique); // seedBasics já criou a padrão
    expect(await pgCode(rule({ active: false }))).toBeUndefined();
    expect(await pgCode(rule({ recurringMonth: 12, priority: 10 }))).toBeUndefined();
    expect(
      await pgCode(rule({ startsOn: "2027-12-20", endsOn: "2027-12-22", priority: 20 })),
    ).toBeUndefined();
  });

  it("intervalo e mês recorrente não se misturam; intervalo vem completo e em ordem", async () => {
    expect(
      await pgCode(rule({ startsOn: "2027-12-20", endsOn: "2027-12-22", recurringMonth: 12 })),
    ).toBe(SQLSTATE.check);
    expect(await pgCode(rule({ startsOn: "2027-12-20" }))).toBe(SQLSTATE.check);
    expect(await pgCode(rule({ startsOn: "2027-12-22", endsOn: "2027-12-20" }))).toBe(
      SQLSTATE.check,
    );
    expect(await pgCode(rule({ recurringMonth: 13 }))).toBe(SQLSTATE.check);
    expect(await pgCode(rule({ priceCents: -1, recurringMonth: 11 }))).toBe(SQLSTATE.check);
  });
});

describe("configurações e usuários", () => {
  it("settings é linha única e nasce com os padrões da especificação", async () => {
    expect(await pgCode(pool.query("INSERT INTO settings (id) VALUES (2)"))).toBe(SQLSTATE.check);
    await pool.query("INSERT INTO settings DEFAULT VALUES");
    const { rows } = await pool.query("SELECT * FROM settings");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      plan_price_cents: 8500,
      plan_credits: 4,
      plan_payment_due_day: 10,
      service_duration_minutes: 50,
      slot_step_minutes: 50,
      min_lead_minutes: 120,
      max_advance_days: 30,
      cancel_hours_before: 5,
      max_bookings_per_week: 2,
      max_bookings_per_day_per_client: 1,
      closed_weekdays: [0],
      noshow_alert_threshold: 2,
      noshow_alert_window_days: 90,
      completion_correction_days: 7,
      retention_months: 12,
      reminder_hours_before: 24,
      otp_daily_cap: 40,
    });
  });

  it("valores fora da faixa são recusados", async () => {
    expect(await pgCode(pool.query("INSERT INTO settings (min_lead_minutes) VALUES (2000)"))).toBe(
      SQLSTATE.check,
    );
    expect(await pgCode(pool.query("INSERT INTO settings (closed_weekdays) VALUES ('{7}')"))).toBe(
      SQLSTATE.check,
    );
  });

  it("e-mail precisa estar normalizado e o telefone em E.164", async () => {
    const user = (over: Record<string, unknown>) =>
      db.insert(s.user).values({ name: "X", email: "x@example.com", emailVerified: true, ...over });
    expect(await pgCode(user({ email: "X@Example.com" }))).toBe(SQLSTATE.check);
    expect(await pgCode(user({ phoneE164: "11912345678" }))).toBe(SQLSTATE.check);
    expect(await pgCode(user({ phoneE164: "+5511912345678" }))).toBeUndefined();
    expect(await pgCode(user({ email: "y@example.com", role: "ADMIN" }))).toBeUndefined();
  });

  it("I11: nome, e-mail e imagem do usuário têm limite de tamanho", async () => {
    const user = (over: Record<string, unknown>) =>
      db.insert(s.user).values({ name: "X", email: "x@example.com", emailVerified: true, ...over });
    const TOO_LONG = "22001";
    expect(await pgCode(user({ name: "n".repeat(121) }))).toBe(TOO_LONG);
    expect(await pgCode(user({ email: `${"a".repeat(250)}@x.com` }))).toBe(TOO_LONG);
    expect(await pgCode(user({ image: "h".repeat(2049) }))).toBe(TOO_LONG);
    expect(await pgCode(user({ name: "n".repeat(120), image: "h".repeat(2048) }))).toBeUndefined();
  });

  it("id das tabelas de domínio é uuid v7 gerado pelo app", async () => {
    const [barber] = await db.insert(s.barbers).values({ displayName: "Teste" }).returning();
    expect(barber?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});
