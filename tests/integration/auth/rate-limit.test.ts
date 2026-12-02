import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RedisLike } from "@/shared/ratelimit";
import { resetDb } from "../helpers";
import { createAuthKit, type AuthKit } from "./kit";

let kit: AuthKit | undefined;
beforeEach(resetDb);
afterEach(async () => {
  await kit?.stop();
  kit = undefined;
});

const ask = (k: AuthKit, email: string, ip: string) =>
  k.post("/email-otp/send-verification-otp", { email, type: "sign-in" }, { ip });

describe("limites do login (05, 5.5)", () => {
  it("4º pedido por e-mail em 15 min: 429 com Retry-After e sem e-mail novo", async () => {
    kit = await createAuthKit();
    for (let i = 0; i < 3; i++)
      expect((await ask(kit, "ana@example.com", "203.0.113.1")).status).toBe(200);
    const res = await ask(kit, "ana@example.com", "203.0.113.1");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await res.json()).code).toBe("RATE_LIMITED");
    expect(kit.emailSender.sent).toHaveLength(3);
  });

  it("variações do mesmo e-mail caem no mesmo balde", async () => {
    kit = await createAuthKit();
    for (const v of ["ana@example.com", "ANA@example.com", "aNa@Example.com"])
      expect((await ask(kit, v, "203.0.113.2")).status).toBe(200);
    expect((await ask(kit, "Ana@Example.com", "203.0.113.2")).status).toBe(429);
  });

  it("11º pedido do mesmo IP (e-mails diferentes) em 1 hora: 429", async () => {
    kit = await createAuthKit();
    for (let i = 0; i < 10; i++)
      expect((await ask(kit, `u${i}@example.com`, "203.0.113.3")).status).toBe(200);
    expect((await ask(kit, "u10@example.com", "203.0.113.3")).status).toBe(429);
  });

  it("Redis fora do ar: 503 e nenhum e-mail (falha fechada)", async () => {
    const broken: RedisLike = {
      incr: async () => {
        throw new Error("redis fora");
      },
      expire: async () => undefined,
      ttl: async () => -1,
      get: async () => null,
      set: async () => undefined,
    } as unknown as RedisLike;
    kit = await createAuthKit({ redis: broken });
    const res = await ask(kit, "ana@example.com", "203.0.113.4");
    expect(res.status).toBe(503);
    expect(kit.emailSender.sent).toEqual([]);
  });

  it("teto diário: o código acima do teto não sai e a resposta é 429", async () => {
    kit = await createAuthKit({ dailyCap: 2 });
    expect((await ask(kit, "a@example.com", "203.0.113.5")).status).toBe(200);
    expect((await ask(kit, "b@example.com", "203.0.113.6")).status).toBe(200);
    const res = await ask(kit, "c@example.com", "203.0.113.7");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(kit.emailSender.sent).toHaveLength(2);
  });

  it("captcha inválido não gasta o teto diário", async () => {
    kit = await createAuthKit({ dailyCap: 1 });
    const bad = await kit.post(
      "/email-otp/send-verification-otp",
      { email: "a@example.com", type: "sign-in" },
      { ip: "203.0.113.8", token: "ruim" },
    );
    expect(bad.status).toBe(403);
    expect((await ask(kit, "b@example.com", "203.0.113.9")).status).toBe(200);
  });

  it("sem e-mail no corpo de uma rota que exige: 400", async () => {
    kit = await createAuthKit();
    const res = await kit.post(
      "/email-otp/send-verification-otp",
      { type: "sign-in" },
      { ip: "203.0.113.10" },
    );
    expect(res.status).toBe(400);
  });

  it("caminho sem política própria cai no limite global por IP (100/min)", async () => {
    kit = await createAuthKit();
    const hit = () => kit!.post("/get-session-inexistente", {}, { ip: "203.0.113.30" });
    for (let i = 0; i < 100; i++) expect((await hit()).status).not.toBe(429);
    const res = await hit();
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});
