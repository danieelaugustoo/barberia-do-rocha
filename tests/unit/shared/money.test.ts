import { describe, expect, it } from "vitest";
import { formatBRL } from "@/shared/money";

describe("dinheiro", () => {
  it("formata centavos em reais", () => {
    expect(formatBRL(2500)).toBe("R$ 25,00");
    expect(formatBRL(0)).toBe("R$ 0,00");
  });
});
