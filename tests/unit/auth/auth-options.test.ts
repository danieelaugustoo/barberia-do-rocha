import { describe, expect, it, vi } from "vitest";
import { authOptions, STUB_DEPS } from "@/modules/auth/infra/auth-options";

const dev = authOptions({} as never, STUB_DEPS);
const prod = authOptions({} as never, {
  ...STUB_DEPS,
  production: true,
  appUrl: "https://barbearia.example",
});

describe("opções do Better Auth", () => {
  it("o limite interno fica desligado (o limite é o nosso, no Upstash)", () => {
    expect(dev.rateLimit.enabled).toBe(false);
  });

  it("IP só pelo header da Netlify, nunca X-Forwarded-For", () => {
    expect(dev.advanced.ipAddress.ipAddressHeaders).toEqual(["x-nf-client-connection-ip"]);
  });

  it("sessão: 30 dias, sem deslize do Better Auth, fresca por 10 minutos", () => {
    expect(dev.session).toMatchObject({
      expiresIn: 2_592_000,
      disableSessionRefresh: true,
      freshAge: 600,
    });
  });

  it("cookie __Host- só em produção, com Secure/HttpOnly/Lax/Path=/", () => {
    expect("cookiePrefix" in dev.advanced).toBe(false);
    expect(prod.advanced).toMatchObject({
      cookiePrefix: "__Host-",
      defaultCookieAttributes: { secure: true, httpOnly: true, sameSite: "lax", path: "/" },
    });
  });

  it.each([
    "/update-user",
    "/admin/ban-user",
    "/reset-password",
    "/change-email",
    "/email-otp/request-password-reset",
    "/email-otp/reset-password",
    "/email-otp/verify-email",
    "/email-otp/change-email",
    "/email-otp/request-email-change",
    "/admin/update-user",
    "/admin/list-users",
    "/admin/get-user",
    "/admin/list-user-sessions",
    "/admin/revoke-user-session",
    "/admin/revoke-user-sessions",
    "/admin/has-permission",
  ])("caminho %s está desligado", (path) => expect(dev.disabledPaths).toContain(path));

  it("só a origem do app é confiável", () => {
    expect(prod.trustedOrigins).toEqual(["https://barbearia.example"]);
  });

  it("o log do Better Auth passa pelo nosso logger e descarta os argumentos (podem ter dado pessoal)", () => {
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const o = authOptions({} as never, { ...STUB_DEPS, logger });
    const log = o.logger.log as (...args: unknown[]) => void; // o Better Auth passa argumentos extras
    log("error", "falha ao rodar tarefa", new Error("params: ana@example.com"), {
      email: "ana@example.com",
    });
    log("success", "ok");
    log("debug", "ruído");
    expect(logger.error).toHaveBeenCalledWith({}, "falha ao rodar tarefa");
    expect(logger.info).toHaveBeenCalledWith({}, "ok");
    expect(JSON.stringify([logger.error.mock.calls, logger.info.mock.calls])).not.toContain("ana@");
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("2FA: 'confiar neste dispositivo' é neutralizado (1 s), para o funcionário nunca pular o segundo fator por 30 dias", () => {
    const tf = dev.plugins.find((p) => p.id === "two-factor") as {
      options?: { trustDeviceMaxAge?: number };
    };
    expect(tf.options?.trustDeviceMaxAge).toBe(1);
  });
});
