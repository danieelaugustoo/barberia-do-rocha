import { describe, expect, it } from "vitest";
import { creditsUsable as pricingCreditsUsable } from "@/modules/pricing";
import { canActivatePeriod, creditsUsable } from "@/modules/subscriptions";
import { DEFAULT_RULES, rule } from "../fixtures";

describe("canActivatePeriod", () => {
  it("caso 15: dezembro não permite plano", () => {
    expect(canActivatePeriod("2026-12-01", DEFAULT_RULES)).toEqual({
      ok: false,
      code: "PLAN_NOT_ALLOWED_IN_PERIOD",
    });
  });

  it("janeiro permite", () => {
    expect(canActivatePeriod("2027-01-01", DEFAULT_RULES)).toEqual({ ok: true });
  });

  it("D4: regra de 3 dias sem plano não bloqueia o mês inteiro", () => {
    const rules = [
      ...DEFAULT_RULES,
      rule({
        id: "r-feriadao",
        planAllowed: false,
        priority: 20,
        startsOn: "2027-01-10",
        endsOn: "2027-01-12",
      }),
    ];
    expect(canActivatePeriod("2027-01-01", rules)).toEqual({ ok: true });
  });

  it("D4: regra sem plano que cobre todos os dias de um mês de 28 dias bloqueia", () => {
    const rules = [
      ...DEFAULT_RULES,
      rule({
        id: "r-fev",
        planAllowed: false,
        priority: 20,
        startsOn: "2027-02-01",
        endsOn: "2027-02-28",
      }),
    ];
    expect(canActivatePeriod("2027-02-01", rules)).toEqual({
      ok: false,
      code: "PLAN_NOT_ALLOWED_IN_PERIOD",
    });
    expect(canActivatePeriod("2027-03-01", rules)).toEqual({ ok: true });
  });
});

describe("reexportações", () => {
  it("creditsUsable vem de pricing", () => {
    expect(creditsUsable).toBe(pricingCreditsUsable);
  });
});
