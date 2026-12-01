import { describe, expect, it } from "vitest";
import { creditsUsable } from "@/modules/pricing";
import { period } from "../fixtures";

describe("creditsUsable", () => {
  it("PAID vale o mês inteiro", () => {
    expect(creditsUsable(period({ status: "PAID" }), "2027-01-28", 10)).toBe(true);
  });
  it("AWAITING_PAYMENT vale até o dia limite, inclusive", () => {
    const p = period({ status: "AWAITING_PAYMENT" });
    expect(creditsUsable(p, "2027-01-01", 10)).toBe(true);
    expect(creditsUsable(p, "2027-01-10", 10)).toBe(true);
  });
  it("AWAITING_PAYMENT não vale depois do dia limite", () => {
    expect(creditsUsable(period({ status: "AWAITING_PAYMENT" }), "2027-01-11", 10)).toBe(false);
  });
  it("CANCELLED e ausência de período não valem", () => {
    expect(creditsUsable(period({ status: "CANCELLED" }), "2027-01-05", 10)).toBe(false);
    expect(creditsUsable(null, "2027-01-05", 10)).toBe(false);
  });
});
