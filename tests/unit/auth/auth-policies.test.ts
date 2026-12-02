import { describe, expect, it } from "vitest";
import { authPolicyFor } from "@/modules/auth";

describe("authPolicyFor (todo caminho tem política)", () => {
  it.each([
    ["POST", "/email-otp/send-verification-otp", "otp-request", ["email", "ip"]],
    ["POST", "/sign-in/email-otp", "otp-verify", ["email", "ip"]],
    ["POST", "/sign-in/email", "admin-login", ["account", "ip"]],
    ["POST", "/two-factor/verify-totp", "admin-second-factor", ["ip"]],
    ["POST", "/two-factor/verify-backup-code", "admin-second-factor", ["ip"]],
    ["POST", "/passkey/verify-authentication", "admin-second-factor", ["ip"]],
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
