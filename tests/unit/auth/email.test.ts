import { describe, expect, it } from "vitest";
import { normalizeEmail } from "@/modules/auth";

describe("normalizeEmail", () => {
  it("Review Focus 1: maiúsculas, espaços e largura total viram o mesmo e-mail", () => {
    for (const raw of [
      " Vitima@Example.COM ",
      "vitima@example.com",
      "ｖitima@example.com",
      "VITIMA@EXAMPLE.COM\n",
    ]) {
      expect(normalizeEmail(raw)).toBe("vitima@example.com");
    }
  });
});
