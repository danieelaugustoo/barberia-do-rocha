import { describe, expect, it } from "vitest";
import { sanitizeForAudit } from "@/modules/audit";

const REMOVED = "[removido]";

describe("sanitizeForAudit", () => {
  it("troca por [removido] as chaves sensíveis, em qualquer profundidade", () => {
    const out = sanitizeForAudit({
      name: "Ana",
      password: "x",
      nested: {
        accessToken: "t",
        refresh_token: "t",
        keep: 1,
        deep: { backupCodes: ["1"], otp: "123456" },
      },
      senhaAtual: "y",
      clientSecret: "s",
      cookie: "c",
      Authorization: "Bearer a",
    });
    expect(out).toEqual({
      name: "Ana",
      password: REMOVED,
      nested: {
        accessToken: REMOVED,
        refresh_token: REMOVED,
        keep: 1,
        deep: { backupCodes: REMOVED, otp: REMOVED },
      },
      senhaAtual: REMOVED,
      clientSecret: REMOVED,
      cookie: REMOVED,
      Authorization: REMOVED,
    });
  });

  it("também remove chaves de API, privadas, senha curta, frase, assinatura, credencial e IP puro", () => {
    const out = sanitizeForAudit({
      apiKey: "a",
      api_key: "a",
      privateKey: "p",
      pwd: "x",
      passphrase: "x",
      signature: "s",
      credentialID: "c",
      ip: "203.0.113.9",
      ipAddress: "203.0.113.9",
      zip: "01001-000", // "zip" não é "ip": fica
      description: "ok",
    });
    expect(out).toEqual({
      apiKey: REMOVED,
      api_key: REMOVED,
      privateKey: REMOVED,
      pwd: REMOVED,
      passphrase: REMOVED,
      signature: REMOVED,
      credentialID: REMOVED,
      ip: REMOVED,
      ipAddress: REMOVED,
      zip: "01001-000",
      description: "ok",
    });
  });

  it("percorre arrays e mantém o resto", () => {
    expect(sanitizeForAudit([{ otp: "1", a: 1 }, "texto", 3, null, true])).toEqual([
      { otp: REMOVED, a: 1 },
      "texto",
      3,
      null,
      true,
    ]);
  });

  it("valores simples passam como estão; Date vira ISO; bigint vira texto; função e undefined somem", () => {
    expect(sanitizeForAudit("oi")).toBe("oi");
    expect(sanitizeForAudit(7)).toBe(7);
    expect(sanitizeForAudit(null)).toBeNull();
    expect(sanitizeForAudit(undefined)).toBeUndefined();
    expect(
      sanitizeForAudit({
        at: new Date("2027-01-15T12:00:00Z"),
        big: BigInt(10),
        fn: () => 1,
        u: undefined,
      }),
    ).toEqual({ at: "2027-01-15T12:00:00.000Z", big: "10" });
  });

  it("não altera o objeto original", () => {
    const original = { password: "x", a: { token: "t" } };
    sanitizeForAudit(original);
    expect(original).toEqual({ password: "x", a: { token: "t" } });
  });

  it("referência circular e profundidade excessiva não derrubam nem estouram a pilha", () => {
    const a: Record<string, unknown> = { name: "a" };
    a.self = a;
    expect(() => sanitizeForAudit(a)).not.toThrow();
    let deep: Record<string, unknown> = { v: 1 };
    for (let i = 0; i < 100; i++) deep = { child: deep };
    expect(() => sanitizeForAudit(deep)).not.toThrow();
    expect(JSON.stringify(sanitizeForAudit(a))).toContain("[circular]");
    expect(JSON.stringify(sanitizeForAudit(deep))).toContain("[profundo]");
  });

  it("objeto gigante (acima de 20 KB serializado) é truncado, sem perder o aviso", () => {
    const big = { rows: Array.from({ length: 2000 }, (_, i) => ({ i, texto: "x".repeat(20) })) };
    const out = sanitizeForAudit(big) as {
      truncado: boolean;
      tamanhoBytes: number;
      previa: string;
    };
    expect(out.truncado).toBe(true);
    expect(out.tamanhoBytes).toBeGreaterThan(20 * 1024);
    expect(JSON.stringify(out).length).toBeLessThan(5 * 1024);
  });

  it("a prévia do truncado também não vaza chave sensível", () => {
    const big = {
      password: "segredo-no-inicio",
      rows: Array.from({ length: 2000 }, () => "x".repeat(20)),
    };
    expect(JSON.stringify(sanitizeForAudit(big))).not.toContain("segredo-no-inicio");
  });

  it("até 20 KB passa inteiro", () => {
    const ok = { rows: Array.from({ length: 100 }, (_, i) => ({ i })) };
    expect(sanitizeForAudit(ok)).toEqual(ok);
  });
});
