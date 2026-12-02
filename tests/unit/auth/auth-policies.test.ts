import { describe, expect, it } from "vitest";
import { authPolicyFor, CAPTCHA_PATHS, isAllowedAuthPath, isCaptchaGuarded } from "@/modules/auth";

describe("authPolicyFor (todo caminho tem política)", () => {
  it.each([
    ["POST", "/email-otp/send-verification-otp", "otp-request", ["email", "ip"]],
    ["POST", "/sign-in/email-otp", "otp-verify", ["email", "ip"]],
    ["POST", "/sign-in/email", "admin-login", ["account", "ip"]],
    ["POST", "/two-factor/verify-totp", "admin-second-factor", ["ip"]],
    ["POST", "/two-factor/verify-backup-code", "admin-second-factor", ["ip"]],
    ["POST", "/passkey/verify-authentication", "admin-second-factor", ["ip"]],
    // Endpoints que conferem a senha: com sessão roubada seriam um oráculo de senha sem limite.
    ["POST", "/change-password", "admin-second-factor", ["ip"]],
    ["POST", "/two-factor/enable", "admin-second-factor", ["ip"]],
    ["POST", "/two-factor/disable", "admin-second-factor", ["ip"]],
    ["POST", "/two-factor/get-totp-uri", "admin-second-factor", ["ip"]],
    ["POST", "/two-factor/generate-backup-codes", "admin-second-factor", ["ip"]],
  ] as const)("%s %s → %s", (method, path, policy, ids) => {
    expect(authPolicyFor(method, path)).toEqual({ policy, ids });
  });

  it("caminho desconhecido ou de leitura cai na política global por IP", () => {
    for (const [method, path] of [
      ["GET", "/get-session"],
      ["POST", "/sign-out"],
      ["POST", "/coisa/nova"],
      ["GET", "/"],
    ] as const) {
      expect(authPolicyFor(method, path)).toEqual({ policy: "global", ids: ["ip"] });
    }
  });

  it("o método importa: GET em caminho de login não ganha política de login", () => {
    expect(authPolicyFor("GET", "/sign-in/email-otp")).toEqual({ policy: "global", ids: ["ip"] });
  });

  it("variações de caixa, barra final e prefixo /api/auth não escapam da política", () => {
    for (const path of [
      "/Email-OTP/Send-Verification-OTP",
      "/email-otp/send-verification-otp/",
      "/api/auth/email-otp/send-verification-otp",
      "/api/auth/EMAIL-otp/send-verification-otp//",
    ]) {
      expect(authPolicyFor("POST", path).policy).toBe("otp-request");
    }
    expect(authPolicyFor("post", "/sign-in/email").policy).toBe("admin-login");
  });
});

describe("isAllowedAuthPath (lista de caminhos permitidos; o resto é 404)", () => {
  it.each([
    "/email-otp/send-verification-otp",
    "/sign-in/email-otp",
    "/sign-in/email",
    "/sign-out",
    "/get-session",
    "/change-password",
    "/two-factor/verify-totp",
    "/passkey/verify-authentication",
    "/list-sessions",
    "/revoke-session",
  ])("permite %s", (path) => {
    expect(isAllowedAuthPath(path)).toBe(true);
    expect(isAllowedAuthPath(`/api/auth${path}`)).toBe(true);
  });

  it.each([
    "/email-otp/request-password-reset",
    "/email-otp/reset-password",
    "/email-otp/verify-email",
    "/email-otp/change-email",
    "/email-otp/request-email-change",
    "/email-otp/check-verification-otp",
    "/forget-password/email-otp",
    "/reset-password",
    "/request-password-reset",
    "/admin/update-user",
    "/admin/list-users",
    "/admin/set-role",
    "/sign-in/social",
    "/update-user",
    "/change-email",
    "/coisa/nova",
    "/",
    "",
  ])("recusa %s", (path) => {
    expect(isAllowedAuthPath(path)).toBe(false);
    expect(isAllowedAuthPath(`/api/auth${path}`)).toBe(false);
  });

  it.each([
    "/Email-OTP/reset-password",
    "/get-session/",
    "//email-otp/reset-password",
    "/email-otp/reset-password/",
    "/email-otp/send-verification-otp/../reset-password",
    "/GET-SESSION",
  ])("variação de caminho %s não passa", (path) => {
    expect(isAllowedAuthPath(path)).toBe(false);
  });
});

describe("isCaptchaGuarded (limite por e-mail/conta só conta depois do captcha)", () => {
  it.each(CAPTCHA_PATHS)("%s tem captcha", (path) => {
    expect(isCaptchaGuarded(path)).toBe(true);
    expect(isCaptchaGuarded(`/api/auth${path}`)).toBe(true);
  });

  it.each(["/sign-in/email-otp", "/two-factor/verify-totp", "/sign-out", "/get-session", ""])(
    "%s não tem captcha (o limite inteiro vale antes do Better Auth)",
    (path) => expect(isCaptchaGuarded(path)).toBe(false),
  );

  it("toda rota com captcha também está na lista de caminhos permitidos", () => {
    for (const path of CAPTCHA_PATHS) expect(isAllowedAuthPath(path)).toBe(true);
  });
});
