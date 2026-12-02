import { describe, expect, it } from "vitest";
import { loginAttemptActionFor, OBSERVED_PATHS, securityChangeFor } from "@/modules/auth";

describe("caminhos observados dos eventos de funcionário", () => {
  it.each([
    ["/change-password", "PASSWORD"],
    ["/two-factor/enable", "TWO_FACTOR_ENABLED"],
    ["/two-factor/disable", "TWO_FACTOR_DISABLED"],
    ["/two-factor/generate-backup-codes", "RECOVERY_CODES"],
    ["/passkey/verify-registration", "PASSKEY_ADDED"],
    ["/passkey/delete-passkey", "PASSKEY_REMOVED"],
  ])("%s → %s", (path, what) => expect(securityChangeFor(path)).toBe(what));

  it.each([
    ["/sign-in/email", "auth.login_failed"],
    ["/two-factor/verify-totp", "auth.second_factor_failed"],
    ["/two-factor/verify-backup-code", "auth.second_factor_failed"],
    ["/passkey/verify-authentication", "auth.second_factor_failed"],
  ])("falha em %s → %s", (path, action) => expect(loginAttemptActionFor(path)).toBe(action));

  it("caminhos comuns não são observados", () => {
    expect(securityChangeFor("/get-session")).toBeNull();
    expect(loginAttemptActionFor("/sign-out")).toBeNull();
    expect(securityChangeFor("constructor")).toBeNull(); // nada de herança de Object
    expect(loginAttemptActionFor("__proto__")).toBeNull();
    expect(OBSERVED_PATHS).not.toContain("/get-session");
  });

  it("OBSERVED_PATHS junta os dois grupos", () => {
    expect(OBSERVED_PATHS).toEqual(
      expect.arrayContaining(["/change-password", "/sign-in/email", "/passkey/delete-passkey"]),
    );
    expect(OBSERVED_PATHS).toHaveLength(10);
  });
});
