import { describe, expect, it } from "vitest";
import {
  selectForCreditConversion,
  selectForOverdueConversion,
  type ApptForConversion,
} from "@/modules/subscriptions";
import { localToUtc } from "@/shared/time";
import { DEFAULT_RULES, period } from "../fixtures";

const appt = (
  id: string,
  date: string,
  overrides: Partial<ApptForConversion> = {},
): ApptForConversion => ({
  id,
  startsAt: localToUtc(date, "10:00"),
  status: "CONFIRMED",
  paymentKind: "SINGLE",
  subscriptionPeriodId: null,
  ...overrides,
});
const credit = (id: string, date: string, overrides: Partial<ApptForConversion> = {}) =>
  appt(id, date, { paymentKind: "PLAN_CREDIT", subscriptionPeriodId: "p1", ...overrides });

describe("selectForOverdueConversion", () => {
  const awaiting = period({ status: "AWAITING_PAYMENT" });
  const day11 = new Date("2027-01-11T03:05:00Z"); // 00:05 locais do dia 11

  it("caso 11: no dia 11 os créditos futuros do mês voltam a avulso", () => {
    const appointments = [
      credit("a05", "2027-01-05"),
      credit("a20", "2027-01-20"),
      credit("a15", "2027-01-15"),
      appt("avulso", "2027-01-16"),
      credit("cancelado", "2027-01-17", { status: "CANCELLED" }),
      credit("outro-periodo", "2027-01-18", { subscriptionPeriodId: "p9" }),
    ];
    expect(
      selectForOverdueConversion({ appointments, period: awaiting, now: day11, dueDay: 10 }),
    ).toEqual(["a15", "a20"]);
  });

  it("no dia 10 ainda não está em atraso", () => {
    const day10 = new Date("2027-01-10T15:00:00Z");
    expect(
      selectForOverdueConversion({
        appointments: [credit("a15", "2027-01-15")],
        period: awaiting,
        now: day10,
        dueDay: 10,
      }),
    ).toEqual([]);
  });

  it("período pago ou cancelado nunca converte", () => {
    const appointments = [credit("a15", "2027-01-15")];
    for (const status of ["PAID", "CANCELLED"] as const) {
      expect(
        selectForOverdueConversion({
          appointments,
          period: period({ status }),
          now: day11,
          dueDay: 10,
        }),
      ).toEqual([]);
    }
  });
});

describe("selectForCreditConversion", () => {
  const now15 = new Date("2027-01-15T15:00:00Z");

  it("caso 12: marcar pago converte os futuros em ordem de data, até os créditos que restam", () => {
    const appointments = [
      appt("a29", "2027-01-29"),
      appt("a18", "2027-01-18"),
      appt("a25", "2027-01-25"),
      appt("a22", "2027-01-22"),
    ];
    const p = period({ status: "PAID", creditsUsed: 1 });
    expect(
      selectForCreditConversion({
        appointments,
        period: p,
        rules: DEFAULT_RULES,
        now: now15,
        dueDay: 10,
      }),
    ).toEqual(["a18", "a22", "a25"]);
  });

  it("casos 13 e 14: ativar fevereiro converte o horário de 03/02, mas não o de 12/02 (depois do dia 10)", () => {
    const appointments = [appt("a0203", "2027-02-03"), appt("a0212", "2027-02-12")];
    const p = period({ id: "p2", month: "2027-02-01", status: "AWAITING_PAYMENT" });
    const now = new Date("2027-01-25T15:00:00Z");
    expect(
      selectForCreditConversion({ appointments, period: p, rules: DEFAULT_RULES, now, dueDay: 10 }),
    ).toEqual(["a0203"]);
  });

  it("nunca converte cancelado, passado, já em crédito ou de outro mês", () => {
    const appointments = [
      appt("cancelado", "2027-01-20", { status: "CANCELLED" }),
      appt("passado", "2027-01-10"),
      credit("ja-credito", "2027-01-21"),
      appt("fevereiro", "2027-02-02"),
      appt("ok", "2027-01-22"),
    ];
    expect(
      selectForCreditConversion({
        appointments,
        period: period(),
        rules: DEFAULT_RULES,
        now: now15,
        dueDay: 10,
      }),
    ).toEqual(["ok"]);
  });

  it("Review Focus 1: horário de 31/12 23h locais (01/01 em UTC) não entra no período de janeiro", () => {
    const appointments = [
      { ...appt("virada", "2026-12-31"), startsAt: localToUtc("2026-12-31", "23:00") },
    ];
    const now = new Date("2026-12-20T12:00:00Z");
    expect(
      selectForCreditConversion({
        appointments,
        period: period(),
        rules: DEFAULT_RULES,
        now,
        dueDay: 10,
      }),
    ).toEqual([]);
  });

  it("em mês que não permite plano (dezembro) nada converte", () => {
    const appointments = [appt("dez", "2026-12-15")];
    const p = period({ month: "2026-12-01" });
    expect(
      selectForCreditConversion({
        appointments,
        period: p,
        rules: DEFAULT_RULES,
        now: new Date("2026-12-01T12:00:00Z"),
        dueDay: 10,
      }),
    ).toEqual([]);
  });

  it("sem créditos restantes nada converte", () => {
    const p = period({ creditsUsed: 4 });
    expect(
      selectForCreditConversion({
        appointments: [appt("a18", "2027-01-18")],
        period: p,
        rules: DEFAULT_RULES,
        now: now15,
        dueDay: 10,
      }),
    ).toEqual([]);
  });

  it("créditos usados acima do total (dado inconsistente) não convertem nem estouram", () => {
    const p = period({ creditsUsed: 5 });
    expect(
      selectForCreditConversion({
        appointments: [appt("a18", "2027-01-18")],
        period: p,
        rules: DEFAULT_RULES,
        now: now15,
        dueDay: 10,
      }),
    ).toEqual([]);
  });

  it("período cancelado não converte", () => {
    const p = period({ status: "CANCELLED" });
    expect(
      selectForCreditConversion({
        appointments: [appt("a18", "2027-01-18")],
        period: p,
        rules: DEFAULT_RULES,
        now: now15,
        dueDay: 10,
      }),
    ).toEqual([]);
  });
});
