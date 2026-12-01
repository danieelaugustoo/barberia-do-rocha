import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { seedBase } from "../../../db/seed/base";
import { assertDevSeedAllowed, seedDev } from "../../../db/seed/dev";
import { dayStatus } from "@/modules/calendar";
import * as s from "@/shared/db/schema";
import { toLocalDate } from "@/shared/time";
import { db, pgCode, pool, resetDb } from "../helpers";

beforeEach(resetDb);
const LOCAL_URL = "postgres://postgres@127.0.0.1:54329/barbearia_test";
// Quarta 14/04/2027: a janela de 2 semanas tem domingos (18 e 25) e Tiradentes (21/04); o mês anterior
// (março) permite plano, ao contrário de dezembro.
const NOW = new Date("2027-04-14T15:00:00Z");

describe("seedBase", () => {
  it("é idempotente e cria só o essencial: settings, serviço, regras, André e nenhuma agenda", async () => {
    await seedBase(db);
    await seedBase(db);
    expect(await db.select().from(s.settings)).toHaveLength(1);
    const services = await db.select().from(s.services);
    expect(services).toHaveLength(1);
    expect(services[0]).toMatchObject({ name: "Corte + barba + sobrancelha", durationMinutes: 50 });
    const rules = await db.select().from(s.priceRules);
    expect(
      rules.map((r) => [r.label, r.priceCents, r.planAllowed, r.recurringMonth, r.priority]).sort(),
    ).toEqual([
      ["Dezembro", 3500, false, 12, 10],
      ["Padrão", 2500, true, null, 0],
    ]);
    const barbers = await db.select().from(s.barbers);
    expect(barbers).toHaveLength(1);
    expect(barbers[0]).toMatchObject({ displayName: "André Rocha", userId: null, active: true });
    expect(await db.select().from(s.scheduleBlocks)).toHaveLength(0);
  });

  it("rodar de novo não desfaz preço que o André alterou", async () => {
    await seedBase(db);
    await db.update(s.priceRules).set({ priceCents: 3000 }).where(eq(s.priceRules.label, "Padrão"));
    await seedBase(db);
    const [rule] = await db.select().from(s.priceRules).where(eq(s.priceRules.label, "Padrão"));
    expect(rule?.priceCents).toBe(3000);
  });
});

describe("assertDevSeedAllowed", () => {
  it("aceita localhost e recusa qualquer outro host", () => {
    expect(() => assertDevSeedAllowed(LOCAL_URL)).not.toThrow();
    expect(() => assertDevSeedAllowed("postgres://u@localhost/x")).not.toThrow();
    expect(() => assertDevSeedAllowed("postgres://u@db.example.com/x")).toThrow(/dados falsos/);
  });
  it("aceita o host do branch de preview quando listado explicitamente", () => {
    expect(() =>
      assertDevSeedAllowed("postgres://u@preview.neon.tech/x", ["preview.neon.tech"]),
    ).not.toThrow();
    expect(() =>
      assertDevSeedAllowed("postgres://u@producao.neon.tech/x", ["preview.neon.tech"]),
    ).toThrow();
  });
});

describe("seedDev", () => {
  it("recusa rodar contra um banco que não é local", async () => {
    await expect(
      seedDev(db, { now: NOW, databaseUrl: "postgres://u@db.example.com/x" }),
    ).rejects.toThrow(/dados falsos/);
    expect(await db.select().from(s.user)).toHaveLength(0);
  });

  it("cria clientes falsos, agenda sem domingo nem feriado, planos nos 3 estados e atendimentos coerentes", async () => {
    await seedDev(db, { now: NOW, databaseUrl: LOCAL_URL });

    const users = await db.select().from(s.user);
    expect(users).toHaveLength(30);
    expect(
      users.every(
        (u) => u.email.endsWith("@example.com") && /^\+55119\d{8}$/.test(u.phoneE164 ?? ""),
      ),
    ).toBe(true);

    const blocks = await db.select().from(s.scheduleBlocks);
    expect(blocks.length).toBeGreaterThan(0);
    const overrides = await db.select().from(s.calendarOverrides);
    expect(overrides.length).toBeGreaterThan(0);
    const dates = [...new Set(blocks.map((b) => b.date))];
    expect(dates.every((d) => !dayStatus(d, overrides, [0]).closed)).toBe(true);
    expect(dates).not.toContain("2027-04-18"); // domingo
    expect(dates).not.toContain("2027-04-21"); // Tiradentes
    expect(dates.every((d) => d >= "2027-04-14" && d <= "2027-04-27")).toBe(true);

    const periods = await db.select().from(s.subscriptionPeriods);
    expect(periods.some((p) => p.status === "PAID")).toBe(true);
    expect(periods.some((p) => p.status === "AWAITING_PAYMENT" && p.month === "2027-04-01")).toBe(
      true,
    );
    expect(periods.some((p) => p.status === "AWAITING_PAYMENT" && p.month === "2027-03-01")).toBe(
      true,
    ); // em atraso

    const appts = await db.select().from(s.appointments);
    expect(appts.some((a) => a.status === "COMPLETED" && a.paymentStatus === "PAID")).toBe(true);
    expect(appts.some((a) => a.status === "COMPLETED" && a.paymentStatus === "PENDING")).toBe(true);
    expect(appts.some((a) => a.status === "CONFIRMED" && a.startsAt > NOW)).toBe(true);
    expect(appts.some((a) => a.status === "CANCELLED")).toBe(true);
    expect(appts.every((a) => !dayStatus(toLocalDate(a.startsAt), overrides, [0]).closed)).toBe(
      true,
    );

    for (const p of periods) {
      const used = appts.filter(
        (a) => a.subscriptionPeriodId === p.id && a.status !== "CANCELLED",
      ).length;
      expect(p.creditsUsed).toBe(used);
    }
  });

  it("rodar de novo não duplica nada", async () => {
    await seedDev(db, { now: NOW, databaseUrl: LOCAL_URL });
    const before = (
      await pool.query(
        'SELECT (SELECT count(*) FROM appointments) a, (SELECT count(*) FROM schedule_blocks) b, (SELECT count(*) FROM "user") u',
      )
    ).rows[0];
    expect(await pgCode(seedDev(db, { now: NOW, databaseUrl: LOCAL_URL }))).toBeUndefined();
    const after = (
      await pool.query(
        'SELECT (SELECT count(*) FROM appointments) a, (SELECT count(*) FROM schedule_blocks) b, (SELECT count(*) FROM "user") u',
      )
    ).rows[0];
    expect(after).toEqual(before);
  });
});
