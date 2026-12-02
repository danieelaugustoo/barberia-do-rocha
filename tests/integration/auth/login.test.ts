import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as s from "@/shared/db/schema";
import { db, resetDb } from "../helpers";
import { cookiesOf, createAuthKit, type AuthKit } from "./kit";

let kit: AuthKit;
// Kit novo a cada teste: o Redis em memória não carrega limites de um teste para o outro.
beforeEach(async () => {
  await resetDb();
  kit = await createAuthKit();
});
afterEach(() => kit.stop());

const EMAIL = "ana@example.com";
const IP = "203.0.113.7";

async function signIn(email: string, otp: string, ip = IP) {
  return kit.post("/sign-in/email-otp", { email, otp }, { ip, token: null });
}

describe("login por código de e-mail (05, 5.2)", () => {
  it("fluxo completo: pede, recebe, entra; vira CLIENT ativo com sessão de 30 dias sem teto", async () => {
    const { res, code } = await kit.requestCode(EMAIL, { ip: IP });
    expect(res.status).toBe(200);
    expect(code).toMatch(/^\d{6}$/);

    const login = await signIn(EMAIL, code!);
    expect(login.status).toBe(200);
    expect(cookiesOf(login).join(";")).toContain("session_token");

    const [user] = await db.select().from(s.user).where(eq(s.user.email, EMAIL));
    expect(user).toMatchObject({ role: "CLIENT", status: "ACTIVE" });
    const [session] = await db.select().from(s.session);
    expect(session?.maxExpiresAt).toBeNull();
    const days = (session!.expiresAt.getTime() - kit.clock.now().getTime()) / 86_400_000;
    expect(days).toBeCloseTo(30, 0);
  });

  it("e-mail é normalizado ao criar a conta", async () => {
    const { code } = await kit.requestCode("Ana@Example.COM", { ip: IP });
    await signIn("Ana@Example.COM", code!);
    const rows = await db.select().from(s.user);
    expect(rows.map((r) => r.email)).toEqual([EMAIL]);
  });

  it("5 códigos errados invalidam o código; o certo depois também falha", async () => {
    const { code } = await kit.requestCode(EMAIL, { ip: IP });
    for (let i = 0; i < 5; i++) {
      const bad = await signIn(EMAIL, code === "000000" ? "111111" : "000000");
      expect(bad.status).toBeGreaterThanOrEqual(400);
    }
    expect((await signIn(EMAIL, code!)).status).toBeGreaterThanOrEqual(400);
  });

  it("o código só vale uma vez", async () => {
    const { code } = await kit.requestCode(EMAIL, { ip: IP });
    expect((await signIn(EMAIL, code!)).status).toBe(200);
    expect((await signIn(EMAIL, code!)).status).toBeGreaterThanOrEqual(400);
  });

  it("um novo código invalida o anterior", async () => {
    const first = await kit.requestCode(EMAIL, { ip: IP });
    const second = await kit.requestCode(EMAIL, { ip: IP });
    if (first.code !== second.code) {
      expect((await signIn(EMAIL, first.code!)).status).toBeGreaterThanOrEqual(400);
    }
    expect((await signIn(EMAIL, second.code!)).status).toBe(200);
  });

  it("resposta de pedir código é idêntica para e-mail conhecido e desconhecido", async () => {
    const first = await kit.requestCode(EMAIL, { ip: IP });
    await signIn(EMAIL, first.code!);
    const known = await kit.requestCode(EMAIL, { ip: "203.0.113.8" });
    const unknown = await kit.requestCode("nova@example.com", { ip: "203.0.113.9" });
    expect(known.res.status).toBe(unknown.res.status);
    expect(await known.res.text()).toBe(await unknown.res.text());
  });

  it("cadastro por senha segue recusado", async () => {
    const res = await kit.post(
      "/sign-up/email",
      { email: "x@example.com", password: "p".repeat(20), name: "X" },
      { ip: IP },
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(s.user)).toHaveLength(0);
  });

  it("conta bloqueada não abre sessão", async () => {
    const first = await kit.requestCode(EMAIL, { ip: IP });
    await signIn(EMAIL, first.code!);
    await db.update(s.user).set({ status: "BLOCKED" }).where(eq(s.user.email, EMAIL));
    await db.delete(s.session);
    const next = await kit.requestCode(EMAIL, { ip: IP });
    const res = await signIn(EMAIL, next.code!);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(s.session)).toHaveLength(0);
  });

  it.each([
    "/update-user",
    "/change-email",
    "/verify-email",
    "/request-password-reset",
    "/reset-password",
    "/email-otp/check-verification-otp",
    "/admin/ban-user",
    "/admin/update-user",
    "/email-otp/request-password-reset",
    "/email-otp/reset-password",
    "/email-otp/verify-email",
    "/email-otp/change-email",
    "/email-otp/request-email-change",
    "/coisa/nova",
  ])("caminho desligado %s responde 404", async (path) => {
    expect((await kit.post(path, {}, { ip: IP })).status).toBe(404);
  });
});

describe("captcha (Turnstile)", () => {
  it("sem token: 400 e nenhum e-mail sai", async () => {
    const res = await kit.post(
      "/email-otp/send-verification-otp",
      { email: EMAIL, type: "sign-in" },
      { ip: IP, token: null },
    );
    expect(res.status).toBe(400);
    expect(kit.emailSender.sent).toEqual([]);
  });

  it("token inválido: 403 e nenhum e-mail sai", async () => {
    const res = await kit.post(
      "/email-otp/send-verification-otp",
      { email: EMAIL, type: "sign-in" },
      { ip: IP, token: "ruim" },
    );
    expect(res.status).toBe(403);
    expect(kit.emailSender.sent).toEqual([]);
  });
});
