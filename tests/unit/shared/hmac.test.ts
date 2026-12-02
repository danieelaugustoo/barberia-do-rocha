import { describe, expect, it } from "vitest";
import { hmacHex } from "@/shared/http/hmac";

const SECRET_A = "a".repeat(32);
const SECRET_B = "b".repeat(32);

describe("hmacHex", () => {
  it("é determinístico e tem 64 caracteres hexadecimais", () => {
    expect(hmacHex(SECRET_A, "vitima@example.com")).toMatch(/^[0-9a-f]{64}$/);
    expect(hmacHex(SECRET_A, "x")).toBe(hmacHex(SECRET_A, "x"));
  });
  it("segredos e valores diferentes dão saídas diferentes", () => {
    expect(hmacHex(SECRET_A, "x")).not.toBe(hmacHex(SECRET_B, "x"));
    expect(hmacHex(SECRET_A, "x")).not.toBe(hmacHex(SECRET_A, "y"));
  });
  it("a saída não contém o valor original", () => {
    expect(hmacHex(SECRET_A, "203.0.113.7")).not.toContain("203");
  });
});
