import { describe, expect, it } from "vitest";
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

  it.each(["/update-user", "/admin/ban-user", "/reset-password", "/change-email"])(
    "caminho %s está desligado",
    (path) => expect(dev.disabledPaths).toContain(path),
  );

  it("só a origem do app é confiável", () => {
    expect(prod.trustedOrigins).toEqual(["https://barbearia.example"]);
  });
});
