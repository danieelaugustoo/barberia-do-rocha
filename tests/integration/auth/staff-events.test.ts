import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as s from "@/shared/db/schema";
import { db, resetDb } from "../helpers";
import { createAuthKit, type AuthKit } from "./kit";

const CHROME_WIN =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0";
const IP = "203.0.113.55";
const EMAIL = "rocha@example.com";
const PASSWORD = "senha-provisoria-longa-1";

let kit: AuthKit;
beforeEach(async () => {
  await resetDb();
  kit = await createAuthKit();
});
afterEach(() => kit.stop());

const signIn = (userAgent: string, password = PASSWORD, email = EMAIL) =>
  kit.post("/sign-in/email", { email, password }, { ip: IP, userAgent });
const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
const mails = (kind: string) => kit.emailSender.sent.filter((m) => m.kind === kind);
const audit = async (action: string) =>
  (await db.select().from(s.auditLog)).filter((r) => r.action === action);

describe("dispositivo novo", () => {
  it("primeiro login: 1 dispositivo conhecido, nenhum e-mail de dispositivo novo", async () => {
    await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    expect((await signIn(CHROME_WIN)).status).toBe(200);
    expect(await db.select().from(s.knownDevices)).toHaveLength(1);
    expect(mails("admin_new_device")).toHaveLength(0);
    expect(await audit("auth.login")).toHaveLength(1);
    expect(await audit("auth.new_device")).toHaveLength(0);
  });

  it("segundo login com outro dispositivo: 1 e-mail com o rótulo e sem IP; auditoria auth.new_device", async () => {
    await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    await signIn(FIREFOX_LINUX);
    await signIn(CHROME_WIN);
    const [mail] = mails("admin_new_device");
    expect(mails("admin_new_device")).toHaveLength(1);
    expect(mail?.to).toBe(EMAIL);
    expect(mail?.text).toContain("Chrome em Windows");
    expect(mail?.text).not.toContain(IP);
    expect(await db.select().from(s.knownDevices)).toHaveLength(2);
    expect(await audit("auth.new_device")).toHaveLength(1);
  });

  it("login repetido no mesmo dispositivo (outra versão do navegador): sem e-mail", async () => {
    await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    await signIn(CHROME_WIN);
    await signIn(CHROME_WIN.replace("131.0.0.0", "140.0.0.0"));
    expect(mails("admin_new_device")).toHaveLength(0);
    expect(await db.select().from(s.knownDevices)).toHaveLength(1);
    expect(await audit("auth.login")).toHaveLength(2);
  });

  it("login de cliente não gera alerta, nem dispositivo, nem auditoria de login", async () => {
    const email = "cliente@example.com";
    const first = await kit.requestCode(email, { ip: IP });
    const res = await kit.post(
      "/sign-in/email-otp",
      { email, otp: first.code },
      { ip: IP, userAgent: CHROME_WIN },
    );
    expect(res.status).toBe(200);
    expect(await db.select().from(s.knownDevices)).toHaveLength(0);
    expect(mails("admin_new_device")).toHaveLength(0);
    expect(await audit("auth.login")).toHaveLength(0);
  });

  it("o banco guarda só o HMAC e o rótulo: nem User-Agent nem IP", async () => {
    await kit.seedStaff({ email: EMAIL, role: "BARBER", password: PASSWORD });
    await signIn(CHROME_WIN);
    const dump = JSON.stringify([
      await db.select().from(s.knownDevices),
      await db.select().from(s.auditLog),
    ]);
    expect(dump).not.toContain(IP);
    expect(dump).not.toContain("Mozilla");
  });
});

describe("falhas e mudanças de segurança", () => {
  it("senha errada de funcionário: auth.login_failed sem a senha, com ip em hash", async () => {
    const userId = await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    const wrong = "senha-errada-que-nao-pode-aparecer";
    const res = await signIn(CHROME_WIN, wrong);
    expect(res.status).toBeGreaterThanOrEqual(400);
    const [row] = await audit("auth.login_failed");
    expect(row).toMatchObject({ actorId: userId, actorKind: "ADMIN", entity: "user" });
    expect(row?.ipHash).toMatch(/^[0-9a-f]{64}$/);
    const dump = JSON.stringify(await db.select().from(s.auditLog));
    expect(dump).not.toContain(wrong);
    expect(dump).not.toContain(IP);
    expect(await db.select().from(s.knownDevices)).toHaveLength(0);
  });

  it("e-mail inexistente também é auditado, como SYSTEM e sem usuário", async () => {
    await signIn(CHROME_WIN, "qualquer-senha-12345", "ninguem@example.com");
    const [row] = await audit("auth.login_failed");
    expect(row).toMatchObject({ actorId: null, actorKind: "SYSTEM", entityId: null });
    expect(JSON.stringify(row)).not.toContain("ninguem@example.com");
  });

  it("troca de senha: e-mail admin_security_change e auditoria auth.security_change", async () => {
    await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    const login = await signIn(CHROME_WIN);
    kit.emailSender.clear();
    const res = await kit.post(
      "/change-password",
      {
        currentPassword: PASSWORD,
        newPassword: "outra-senha-bem-longa-2",
        revokeOtherSessions: false,
      },
      { ip: IP, cookie: cookieOf(login), userAgent: CHROME_WIN },
    );
    expect(res.status).toBe(200);
    const [mail] = mails("admin_security_change");
    expect(mails("admin_security_change")).toHaveLength(1);
    expect(mail?.text).toContain("A senha foi alterada");
    const [row] = await audit("auth.security_change");
    expect(row?.after).toEqual({ what: "PASSWORD" });
    expect(JSON.stringify(await db.select().from(s.auditLog))).not.toContain("outra-senha");
  });

  it("troca de senha tira a obrigação de trocar a senha provisória", async () => {
    const userId = await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    await db.update(s.user).set({ mustChangePassword: true }).where(eq(s.user.id, userId));
    const login = await signIn(CHROME_WIN);
    const res = await kit.post(
      "/change-password",
      {
        currentPassword: PASSWORD,
        newPassword: "outra-senha-bem-longa-2",
        revokeOtherSessions: true,
      },
      { ip: IP, cookie: cookieOf(login), userAgent: CHROME_WIN },
    );
    expect(res.status).toBe(200);
    const [user] = await db.select().from(s.user).where(eq(s.user.id, userId));
    expect(user?.mustChangePassword).toBe(false);
  });

  it("troca de senha que falha não tira a obrigação de trocar", async () => {
    const userId = await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    await db.update(s.user).set({ mustChangePassword: true }).where(eq(s.user.id, userId));
    const login = await signIn(CHROME_WIN);
    await kit.post(
      "/change-password",
      { currentPassword: "errada-errada-errada", newPassword: "outra-senha-bem-longa-2" },
      { ip: IP, cookie: cookieOf(login), userAgent: CHROME_WIN },
    );
    const [user] = await db.select().from(s.user).where(eq(s.user.id, userId));
    expect(user?.mustChangePassword).toBe(true);
  });

  it("troca de senha que falha (senha atual errada): sem e-mail e sem auditoria de mudança", async () => {
    await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    const login = await signIn(CHROME_WIN);
    kit.emailSender.clear();
    const res = await kit.post(
      "/change-password",
      { currentPassword: "errada-errada-errada", newPassword: "outra-senha-bem-longa-2" },
      { ip: IP, cookie: cookieOf(login), userAgent: CHROME_WIN },
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(mails("admin_security_change")).toHaveLength(0);
    expect(await audit("auth.security_change")).toHaveLength(0);
  });

  it("ativar o app autenticador (2FA): e-mail e auditoria", async () => {
    await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    const login = await signIn(CHROME_WIN);
    kit.emailSender.clear();
    const res = await kit.post(
      "/two-factor/enable",
      { password: PASSWORD },
      { ip: IP, cookie: cookieOf(login), userAgent: CHROME_WIN },
    );
    expect(res.status).toBe(200);
    expect(mails("admin_security_change")[0]?.text).toContain("O app autenticador foi ativado");
    const [row] = await audit("auth.security_change");
    expect(row?.after).toEqual({ what: "TWO_FACTOR_ENABLED" });
    // O segredo e os códigos de recuperação que o endpoint devolve nunca vão para a auditoria.
    const dump = JSON.stringify(await db.select().from(s.auditLog));
    expect(dump).not.toMatch(/otpauth|backup/i);
  });

  it("falha do envio de e-mail não derruba o login", async () => {
    await kit.seedStaff({ email: EMAIL, role: "ADMIN", password: PASSWORD });
    await signIn(FIREFOX_LINUX);
    kit.emailSender.send = async () => {
      throw new Error("provedor fora do ar: destinatario@example.com");
    };
    const res = await signIn(CHROME_WIN);
    expect(res.status).toBe(200);
    expect(JSON.stringify(kit.logs)).not.toContain("destinatario@example.com");
  });
});

describe("papel de quem gera o evento vem do banco", () => {
  it("usuário CLIENT que chama /change-password não gera aviso de funcionário", async () => {
    const [client] = await db
      .insert(s.user)
      .values({ name: "C", email: "c@example.com", emailVerified: true })
      .returning();
    const headers = await kit.login(client!.id);
    const cookie = headers.get("cookie") ?? "";
    await kit.post(
      "/change-password",
      { currentPassword: "x".repeat(12), newPassword: "y".repeat(14) },
      { ip: IP, cookie, userAgent: CHROME_WIN },
    );
    expect(mails("admin_security_change")).toHaveLength(0);
    expect(await audit("auth.security_change")).toHaveLength(0);
    expect(await db.select().from(s.user).where(eq(s.user.id, client!.id))).toHaveLength(1);
  });
});
