import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as s from "@/shared/db/schema";
import { NEW_PW, STAFF_PW } from "../../helpers/fake-credentials";
import { db, resetDb } from "../helpers";
import { createAuthKit, type AuthKit } from "./kit";

let kit: AuthKit;
beforeEach(async () => {
  await resetDb();
  kit = await createAuthKit();
});
afterEach(() => kit.stop());

const STAFF = "dono@example.com";
const IP = "203.0.113.80";
const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
const loginPassword = (email = STAFF, password = STAFF_PW) =>
  kit.post(
    "/sign-in/email",
    { email, password },
    { ip: IP, userAgent: "Mozilla/5.0 (X11; Linux x86_64) Firefox/128.0" },
  );

describe("C1: funcionário não entra pelo código de e-mail (sem senha, TOTP nem passkey)", () => {
  it("pedir código para e-mail de funcionário responde igual ao de e-mail desconhecido, mas não envia nada", async () => {
    await kit.seedStaff({ email: STAFF, role: "ADMIN", password: STAFF_PW });
    const staff = await kit.post(
      "/email-otp/send-verification-otp",
      { email: STAFF, type: "sign-in" },
      { ip: IP },
    );
    const unknown = await kit.post(
      "/email-otp/send-verification-otp",
      { email: "ninguem@example.com", type: "sign-in" },
      { ip: IP },
    );
    expect(staff.status).toBe(200);
    expect(await staff.json()).toEqual(await unknown.json());
    expect(kit.emailSender.last(STAFF)).toBeUndefined();
    expect(kit.emailSender.last("ninguem@example.com")).toBeDefined();
  });

  it("mesmo com um código válido na mão (era cliente quando pediu), a sessão não nasce se virou funcionário", async () => {
    const email = "virou@example.com";
    const first = await kit.requestCode(email, { ip: IP });
    await kit.post("/sign-in/email-otp", { email, otp: first.code }, { ip: IP });
    await db.delete(s.session);
    const second = await kit.requestCode(email, { ip: IP });
    expect(second.code).toMatch(/^\d{6}$/);
    await db.update(s.user).set({ role: "ADMIN" }).where(eq(s.user.email, email));
    const res = await kit.post("/sign-in/email-otp", { email, otp: second.code }, { ip: IP });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(s.session)).toHaveLength(0);
  });

  it("cliente segue entrando normalmente pelo código", async () => {
    const { code } = await kit.requestCode("cliente@example.com", { ip: IP });
    const res = await kit.post(
      "/sign-in/email-otp",
      { email: "cliente@example.com", otp: code },
      { ip: IP },
    );
    expect(res.status).toBe(200);
    expect(await db.select().from(s.session)).toHaveLength(1);
  });
});

describe("I1: anônimo não tranca a verificação do código de outra pessoa", () => {
  it("12 tentativas erradas de IPs diferentes com o e-mail da vítima não a impedem de entrar", async () => {
    const victim = "vitima@example.com";
    for (let i = 1; i <= 12; i++)
      await kit.post(
        "/sign-in/email-otp",
        { email: victim, otp: "000000" },
        { ip: `198.51.100.${i}` },
      );
    const { code } = await kit.requestCode(victim, { ip: IP });
    const res = await kit.post("/sign-in/email-otp", { email: victim, otp: code }, { ip: IP });
    expect(res.status).toBe(200);
  });

  it("o mesmo IP insistindo com o mesmo e-mail é limitado (429 com Retry-After)", async () => {
    let last: Response | undefined;
    for (let i = 0; i < 12; i++)
      last = await kit.post(
        "/sign-in/email-otp",
        { email: "alvo@example.com", otp: "000000" },
        { ip: "198.51.100.200" },
      );
    expect(last?.status).toBe(429);
    expect(Number(last?.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("I2: sessão fresca e teto de 8 h não se renovam só com a senha", () => {
  it("trocar a senha pela mesma senha é recusado e não tira a obrigação de trocar", async () => {
    const id = await kit.seedStaff({ email: STAFF, role: "ADMIN", password: STAFF_PW });
    await db.update(s.user).set({ mustChangePassword: true }).where(eq(s.user.id, id));
    const login = await loginPassword();
    const res = await kit.post(
      "/change-password",
      { currentPassword: STAFF_PW, newPassword: STAFF_PW, revokeOtherSessions: true },
      { ip: IP, cookie: cookieOf(login) },
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    const [user] = await db.select().from(s.user).where(eq(s.user.id, id));
    expect(user?.mustChangePassword).toBe(true);
  });

  it("a sessão que substitui a antiga herda o início e o teto (não ganha 8 h novas nem frescor)", async () => {
    await kit.seedStaff({ email: STAFF, role: "ADMIN", password: STAFF_PW });
    const login = await loginPassword();
    const [before] = await db.select().from(s.session);
    kit.clock.advance(5 * 3600);
    const res = await kit.post(
      "/change-password",
      { currentPassword: STAFF_PW, newPassword: NEW_PW, revokeOtherSessions: true },
      { ip: IP, cookie: cookieOf(login) },
    );
    expect(res.status).toBe(200);
    const sessions = await db.select().from(s.session);
    expect(sessions).toHaveLength(1);
    const [after] = sessions;
    expect(after?.maxExpiresAt?.getTime()).toBe(before?.maxExpiresAt?.getTime());
    expect(after?.createdAt.getTime()).toBe(before?.createdAt.getTime());
    expect(after?.expiresAt.getTime()).toBeLessThanOrEqual(before!.maxExpiresAt!.getTime());
  });

  it("um novo login (senha) continua criando sessão nova e fresca", async () => {
    await kit.seedStaff({ email: STAFF, role: "ADMIN", password: STAFF_PW });
    await loginPassword();
    const [first] = await db.select().from(s.session);
    kit.clock.advance(3600);
    await loginPassword();
    const sessions = await db.select().from(s.session);
    const newest = sessions.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    expect(newest?.createdAt.getTime()).toBeGreaterThan(first!.createdAt.getTime());
  });

  it("endpoints que conferem a senha têm limite por IP (viram 429 depois de 10)", async () => {
    await kit.seedStaff({ email: STAFF, role: "ADMIN", password: STAFF_PW });
    const login = await loginPassword();
    let last: Response | undefined;
    for (let i = 0; i < 12; i++)
      last = await kit.post(
        "/two-factor/get-totp-uri",
        { password: "errada-errada-errada" },
        { ip: "198.51.100.150", cookie: cookieOf(login) },
      );
    expect(last?.status).toBe(429);
  });
});

describe("I4 e M7: nada além do necessário na sessão e no usuário novo", () => {
  it("a sessão não guarda IP nem User-Agent", async () => {
    await kit.seedStaff({ email: STAFF, role: "ADMIN", password: STAFF_PW });
    await loginPassword();
    const { code } = await kit.requestCode("c@example.com", { ip: IP });
    await kit.post(
      "/sign-in/email-otp",
      { email: "c@example.com", otp: code },
      { ip: IP, userAgent: "Mozilla/5.0 Chrome/131" },
    );
    const rows = await db.select().from(s.session);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const row of rows) {
      expect(row.ipAddress).toBeNull();
      expect(row.userAgent).toBeNull();
    }
  });

  it("nome e imagem vindos do navegador no primeiro acesso são ignorados", async () => {
    const { code } = await kit.requestCode("novo@example.com", { ip: IP });
    const res = await kit.post(
      "/sign-in/email-otp",
      {
        email: "novo@example.com",
        otp: code,
        name: "Nome Falso <b>",
        image: "https://evil.example/x.png",
      },
      { ip: IP },
    );
    expect(res.status).toBe(200);
    const [user] = await db.select().from(s.user).where(eq(s.user.email, "novo@example.com"));
    expect(user?.name).toBe("");
    expect(user?.image).toBeNull();
  });
});

describe("M1: senha certa de quem tem 2FA não vira 'login' na auditoria", () => {
  it("sem sessão que sobreviva, não há auth.login, dispositivo nem e-mail de dispositivo novo", async () => {
    const id = await kit.seedStaff({ email: STAFF, role: "ADMIN", password: STAFF_PW });
    await db.update(s.user).set({ twoFactorEnabled: true }).where(eq(s.user.id, id));
    await db.insert(s.twoFactor).values({ userId: id, secret: "x", backupCodes: "x" });
    const res = await loginPassword();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ twoFactorRedirect: true });
    const audit = await db.select().from(s.auditLog);
    expect(audit.filter((r) => r.action === "auth.login")).toHaveLength(0);
    expect(await db.select().from(s.knownDevices)).toHaveLength(0);
  });
});
