import { describe, expect, it } from "vitest";
import { base32Encode, secretFromUri, totp } from "../helpers/totp";

// Vetores do RFC 6238 (Apêndice B, SHA-1, segredo ASCII "12345678901234567890"), 6 dígitos.
const SECRET = base32Encode(new TextEncoder().encode("12345678901234567890"));

describe("totp (gerador de teste)", () => {
  it("base32Encode bate com o valor conhecido do RFC 4648", () => {
    expect(base32Encode(new TextEncoder().encode("foobar"))).toBe("MZXW6YTBOI");
    expect(base32Encode(new Uint8Array())).toBe("");
  });

  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
  ])("RFC 6238, t=%i → %s", (t, code) => expect(totp(SECRET, t * 1000)).toBe(code));

  it("extrai o segredo da URI e recusa sem segredo", () => {
    expect(secretFromUri(`otpauth://totp/App:a@b.com?secret=${SECRET}&issuer=App`)).toBe(SECRET);
    expect(() => secretFromUri("otpauth://totp/App:a@b.com")).toThrow();
  });

  it("base32 inválido falha", () => {
    expect(() => totp("!!!")).toThrow();
  });
});
