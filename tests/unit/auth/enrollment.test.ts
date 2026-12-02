import { describe, expect, it } from "vitest";
import { enrollmentStatus } from "@/modules/auth/domain/enrollment";

const base = { twoFactorEnabled: false, passkeyCount: 0, mustChangePassword: false };

describe("enrollmentStatus (05, 5.3: funcionário só opera com os três em dia)", () => {
  it("cliente é sempre inscrito", () => {
    expect(enrollmentStatus({ role: "CLIENT", ...base })).toEqual({ enrolled: true, missing: [] });
  });

  it("admin sem TOTP e sem passkey: faltam os dois", () => {
    expect(enrollmentStatus({ role: "ADMIN", ...base })).toEqual({
      enrolled: false,
      missing: ["TOTP", "PASSKEY"],
    });
  });

  it("senha provisória vem primeiro na lista", () => {
    expect(enrollmentStatus({ role: "BARBER", ...base, mustChangePassword: true }).missing).toEqual(
      ["PASSWORD_CHANGE", "TOTP", "PASSKEY"],
    );
  });

  it("só com senha trocada, TOTP e ao menos uma passkey está inscrito", () => {
    expect(
      enrollmentStatus({
        role: "ADMIN",
        twoFactorEnabled: true,
        passkeyCount: 1,
        mustChangePassword: false,
      }),
    ).toEqual({ enrolled: true, missing: [] });
    expect(
      enrollmentStatus({
        role: "ADMIN",
        twoFactorEnabled: true,
        passkeyCount: 0,
        mustChangePassword: false,
      }),
    ).toEqual({ enrolled: false, missing: ["PASSKEY"] });
    expect(
      enrollmentStatus({
        role: "ADMIN",
        twoFactorEnabled: false,
        passkeyCount: 2,
        mustChangePassword: false,
      }),
    ).toEqual({ enrolled: false, missing: ["TOTP"] });
  });
});
