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

describe("parseEnv em produção (fase 2)", () => {
  const PROD = {
    NODE_ENV: "production",
    DATABASE_URL: "postgres://u:p@db.example.com:5432/app",
    BETTER_AUTH_SECRET: "a".repeat(32),
    BETTER_AUTH_URL: "https://barbearia.example.com",
    NEXT_PUBLIC_APP_URL: "https://barbearia.example.com",
    IP_HASH_SECRET: "b".repeat(32),
    UPSTASH_REDIS_REST_URL: "https://redis.example.com",
    UPSTASH_REDIS_REST_TOKEN: "t".repeat(20),
    TURNSTILE_SECRET_KEY: "k".repeat(20),
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "s".repeat(20),
    EMAIL_DRIVER: "resend",
  };
  const messageOf = (source: Record<string, string | undefined>) => {
    try {
      parseEnv(source);
    } catch (e) {
      return String(e);
    }
    return "";
  };

  it("aceita produção completa", () => {
    expect(parseEnv(PROD).EMAIL_DRIVER).toBe("resend");
  });

  it("recusa produção sem os segredos de autenticação, citando só os nomes", () => {
    const rest = Object.fromEntries(
      Object.entries(PROD).filter(
        ([k]) => k !== "IP_HASH_SECRET" && k !== "UPSTASH_REDIS_REST_TOKEN",
      ),
    );
    const msg = messageOf(rest);
    expect(msg).toMatch(/IP_HASH_SECRET/);
    expect(msg).toMatch(/UPSTASH_REDIS_REST_TOKEN/);
    expect(msg).not.toContain("a".repeat(32));
  });

  it("recusa segredo curto (31 caracteres) em produção", () => {
    expect(messageOf({ ...PROD, BETTER_AUTH_SECRET: "a".repeat(31) })).toMatch(
      /BETTER_AUTH_SECRET/,
    );
    expect(messageOf({ ...PROD, IP_HASH_SECRET: "b".repeat(31) })).toMatch(/IP_HASH_SECRET/);
  });

  it("recusa driver de e-mail fake ou file em produção", () => {
    expect(messageOf({ ...PROD, EMAIL_DRIVER: "fake" })).toMatch(/EMAIL_DRIVER/);
    expect(messageOf({ ...PROD, EMAIL_DRIVER: "file" })).toMatch(/EMAIL_DRIVER/);
  });

  it("recusa o desvio de verificação do CAPTCHA em produção", () => {
    expect(messageOf({ ...PROD, TURNSTILE_VERIFY_URL: "http://127.0.0.1:9/verify" })).toMatch(
      /TURNSTILE_VERIFY_URL/,
    );
  });

  it("recusa o desvio da checagem de senha vazada (só para teste offline) em produção", () => {
    expect(messageOf({ ...PROD, TEST_SKIP_PWNED_CHECK: "1" })).toMatch(/TEST_SKIP_PWNED_CHECK/);
  });

  it("recusa a chave de teste do CAPTCHA (`stub`) em produção", () => {
    expect(messageOf({ ...PROD, NEXT_PUBLIC_TURNSTILE_SITE_KEY: "stub" })).toMatch(
      /NEXT_PUBLIC_TURNSTILE_SITE_KEY/,
    );
  });

  it("fora de produção nada disso é obrigatório e o driver padrão é fake", () => {
    const env = parseEnv(VALID);
    expect(env.EMAIL_DRIVER).toBe("fake");
    expect(env.IP_HASH_SECRET).toBeUndefined();
  });
});

describe("parseEnv: produção é detectada por vários sinais (NODE_ENV tem padrão development)", () => {
  const BASE = { DATABASE_URL: "postgres://u:p@localhost:54329/db" };
  const TEST_ONLY = [
    { TURNSTILE_VERIFY_URL: "http://127.0.0.1:9/verify" },
    { TEST_SKIP_PWNED_CHECK: "1" },
    { EMAIL_DRIVER: "file", EMAIL_OUTBOX_FILE: "/tmp/x" },
  ];

  it.each([
    ["NETLIFY", { NETLIFY: "true" }],
    ["CONTEXT=production", { CONTEXT: "production" }],
    ["AWS_LAMBDA_FUNCTION_NAME", { AWS_LAMBDA_FUNCTION_NAME: "fn" }],
    ["NODE_ENV=production", { NODE_ENV: "production" }],
  ])(
    "com %s e sem NODE_ENV, os desvios de teste e a falta de configuração são recusados",
    (_n, signal) => {
      expect(() => parseEnv({ ...BASE, ...signal })).toThrow(/obrigatória|EMAIL_DRIVER/);
      for (const extra of TEST_ONLY)
        expect(() => parseEnv({ ...BASE, ...signal, ...extra })).toThrow();
    },
  );

  it("sem nenhum sinal de produção, desenvolvimento segue livre", () => {
    expect(() => parseEnv({ ...BASE, TEST_SKIP_PWNED_CHECK: "1" })).not.toThrow();
  });

  it("CONTEXT=dev (netlify dev) não conta como produção", () => {
    expect(() => parseEnv({ ...BASE, CONTEXT: "dev" })).not.toThrow();
  });
});
