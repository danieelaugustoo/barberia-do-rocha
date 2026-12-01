import { describe, expect, it } from "vitest";
import { parseEnv } from "@/shared/env-schema";

const VALID = { DATABASE_URL: "postgres://u:p@localhost:54329/db", NODE_ENV: "test" };

describe("parseEnv", () => {
  it("aceita ambiente válido", () => {
    expect(parseEnv(VALID).DATABASE_URL).toContain("localhost");
  });

  it("recusa ambiente sem DATABASE_URL e não vaza valores", () => {
    const source = { NODE_ENV: "test", RESEND_API_KEY: "re_secret" };
    expect(() => parseEnv(source)).toThrow(/DATABASE_URL/);
    try {
      parseEnv(source);
    } catch (e) {
      expect(String(e)).not.toContain("re_secret");
    }
  });

  it("recusa valor inválido sem repetir o valor na mensagem", () => {
    const source = { ...VALID, DATABASE_URL: "nao-e-url-segredo123" };
    expect(() => parseEnv(source)).toThrow(/DATABASE_URL/);
    try {
      parseEnv(source);
    } catch (e) {
      expect(String(e)).not.toContain("segredo123");
    }
  });

  it("variáveis das fases seguintes são opcionais por enquanto", () => {
    const env = parseEnv(VALID);
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.NODE_ENV).toBe("test");
  });
});
