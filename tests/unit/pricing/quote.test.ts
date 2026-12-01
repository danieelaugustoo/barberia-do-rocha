import { describe, expect, it } from "vitest";
import { quote, resolvePriceRule } from "@/modules/pricing";
import { DomainError } from "@/shared/errors";
import { localToUtc } from "@/shared/time";
import { DEFAULT_RULES, period, rule } from "../fixtures";

const at = (local: string) => localToUtc(local.slice(0, 10), local.slice(11));
const q = (local: string, p = null as ReturnType<typeof period> | null, rules = DEFAULT_RULES) =>
  quote({ startsAt: at(local), rules, period: p, planPaymentDueDay: 10 });
const errorOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
};

describe("quote (tabela 1.10)", () => {
  it.each([
    ["caso 1", "2026-11-16 10:00", null, { kind: "SINGLE", priceCents: 2500, reason: "NO_PLAN" }],
    [
      "caso 2",
      "2026-12-15 10:00",
      null,
      { kind: "SINGLE", priceCents: 3500, reason: "PLAN_NOT_ALLOWED_IN_PERIOD" },
    ],
    [
      "caso 3",
      "2026-11-10 10:00",
      period({ month: "2026-11-01" }),
      { kind: "PLAN_CREDIT", priceCents: 0 },
    ],
    [
      "caso 4",
      "2026-11-24 10:00",
      period({ month: "2026-11-01", creditsUsed: 4 }),
      { kind: "SINGLE", priceCents: 2500, reason: "NO_CREDITS_LEFT" },
    ],
    [
      "caso 5",
      "2026-12-10 10:00",
      period({ month: "2026-12-01" }),
      { kind: "SINGLE", priceCents: 3500, reason: "PLAN_NOT_ALLOWED_IN_PERIOD" },
    ],
    ["caso 7", "2026-12-31 23:00", null, { kind: "SINGLE", priceCents: 3500 }],
    ["caso 8", "2027-01-08 10:00", period({ status: "AWAITING_PAYMENT" }), { kind: "PLAN_CREDIT" }],
    ["caso 9", "2027-01-10 18:00", period({ status: "AWAITING_PAYMENT" }), { kind: "PLAN_CREDIT" }],
    [
      "caso 10",
      "2027-01-11 09:00",
      period({ status: "AWAITING_PAYMENT" }),
      { kind: "SINGLE", priceCents: 2500, reason: "PLAN_OVERDUE" },
    ],
  ])("%s", (_, local, p, expected) => {
    expect(q(local, p)).toMatchObject(expected);
  });

  it("caso 6: vale a data do atendimento, não a de criação (quote nem recebe a data de criação)", () => {
    // Marcado em 28/11 para 03/12: só a data do atendimento entra na conta.
    expect(q("2026-12-03 10:00")).toMatchObject({ kind: "SINGLE", priceCents: 3500 });
  });

  it("caso 29: regra inativa é ignorada", () => {
    const rules = [
      rule(),
      rule({
        id: "r-dez",
        priceCents: 3500,
        planAllowed: false,
        priority: 10,
        recurringMonth: 12,
        active: false,
      }),
    ];
    expect(q("2026-12-15 10:00", null, rules)).toMatchObject({ priceCents: 2500 });
    expect(q("2026-12-15 10:00", period({ month: "2026-12-01" }), rules).kind).toBe("PLAN_CREDIT");
  });

  it("caso 39: data específica com prioridade 20 vence dezembro", () => {
    const rules = [
      ...DEFAULT_RULES,
      rule({
        id: "r-x",
        priceCents: 4000,
        priority: 20,
        startsOn: "2026-12-20",
        endsOn: "2026-12-22",
      }),
    ];
    expect(q("2026-12-21 10:00", null, rules)).toMatchObject({
      priceCents: 4000,
      priceRuleId: "r-x",
    });
    expect(q("2026-12-22 10:00", null, rules)).toMatchObject({ priceCents: 4000 });
    expect(q("2026-12-23 10:00", null, rules)).toMatchObject({ priceCents: 3500 });
  });

  it("Review Focus 1: 31/12 23:00 locais é dezembro; 01/01 00:00 locais já é a regra padrão", () => {
    expect(q("2026-12-31 23:00")).toMatchObject({ priceCents: 3500 });
    expect(q("2027-01-01 00:00")).toMatchObject({ priceCents: 2500 });
  });

  it("Review Focus 1: período de outro mês é ignorado (31/12 local com período de janeiro)", () => {
    expect(q("2026-12-31 23:00", period({ month: "2027-01-01" }))).toMatchObject({
      kind: "SINGLE",
      priceCents: 3500,
      reason: "PLAN_NOT_ALLOWED_IN_PERIOD", // 31/12 local é dezembro: plano não vale
    });
    // Mesmo descuido em mês com plano: o período de fevereiro não vale para 31/01 local.
    expect(q("2027-01-31 23:00", period({ month: "2027-02-01" }))).toMatchObject({
      kind: "SINGLE",
      reason: "NO_PLAN",
    });
  });

  it("I2: em mês sem plano o motivo é sempre 'plano não vale', mesmo sem período (ninguém tem período em dezembro)", () => {
    expect(q("2026-12-15 10:00")).toMatchObject({ reason: "PLAN_NOT_ALLOWED_IN_PERIOD" });
    expect(q("2026-11-16 10:00")).toMatchObject({ reason: "NO_PLAN" }); // mês com plano, cliente sem período
  });

  it("período CANCELLED não dá crédito", () => {
    expect(q("2027-01-15 10:00", period({ status: "CANCELLED" }))).toMatchObject({
      kind: "SINGLE",
      reason: "NO_PLAN",
    });
  });

  it("último crédito ainda vale (3 de 4 usados)", () => {
    expect(q("2027-01-15 10:00", period({ creditsUsed: 3 }))).toMatchObject({
      kind: "PLAN_CREDIT",
      subscriptionPeriodId: "p1",
      priceRuleId: "r-default",
    });
  });

  it("plano em atraso vem antes de sem créditos", () => {
    expect(
      q("2027-01-20 10:00", period({ status: "AWAITING_PAYMENT", creditsUsed: 4 })),
    ).toMatchObject({
      reason: "PLAN_OVERDUE",
    });
  });
});

describe("resolvePriceRule", () => {
  it("Review Focus 5: sem regra padrão ativa lança PRICE_RULE_MISSING (nunca preço 0)", () => {
    const e = errorOf(() => q("2027-01-15 10:00", null, []));
    expect(e).toBeInstanceOf(DomainError);
    expect((e as DomainError).code).toBe("PRICE_RULE_MISSING");
    const onlyInactive = errorOf(() => resolvePriceRule("2027-01-15", [rule({ active: false })]));
    expect((onlyInactive as DomainError).code).toBe("PRICE_RULE_MISSING");
  });

  it("Review Focus 5: empate de prioridade usa createdAt mais recente", () => {
    const rules = [
      rule({
        id: "velha",
        priority: 5,
        priceCents: 1000,
        startsOn: "2027-01-01",
        endsOn: "2027-01-31",
        createdAt: new Date("2026-01-01T00:00:00Z"),
      }),
      rule({
        id: "nova",
        priority: 5,
        priceCents: 1100,
        startsOn: "2027-01-01",
        endsOn: "2027-01-31",
        createdAt: new Date("2026-06-01T00:00:00Z"),
      }),
      rule(),
    ];
    expect(resolvePriceRule("2027-01-15", rules).id).toBe("nova");
  });

  it("empate total (prioridade e createdAt) desempata pelo id, de forma determinística", () => {
    const base = {
      priority: 5,
      startsOn: "2027-01-01",
      endsOn: "2027-01-31",
      createdAt: new Date("2026-06-01T00:00:00Z"),
    };
    const rules = [rule({ id: "a", ...base }), rule({ id: "b", ...base }), rule()];
    expect(resolvePriceRule("2027-01-15", rules).id).toBe("b");
    expect(resolvePriceRule("2027-01-15", [...rules].reverse()).id).toBe("b");
  });

  it("regra com só uma das datas não cobre dia nenhum (dado inconsistente)", () => {
    const half = rule({ id: "meia", priority: 50, startsOn: "2027-01-01", endsOn: null });
    expect(resolvePriceRule("2027-01-15", [half, rule()]).id).toBe("r-default");
  });
});
