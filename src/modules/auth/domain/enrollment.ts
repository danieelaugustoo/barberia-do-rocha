import type { Role } from "./session-types";

export type EnrollmentStep = "PASSWORD_CHANGE" | "TOTP" | "PASSKEY";

/**
 * Funcionário só opera com senha própria (não a provisória), TOTP e ao menos uma passkey (05, 5.3).
 * Cliente entra por código no e-mail e está sempre "inscrito".
 */
export function enrollmentStatus(input: {
  role: Role;
  twoFactorEnabled: boolean;
  passkeyCount: number;
  mustChangePassword: boolean;
}): { enrolled: boolean; missing: EnrollmentStep[] } {
  if (input.role === "CLIENT") return { enrolled: true, missing: [] };
  const missing: EnrollmentStep[] = [];
  if (input.mustChangePassword) missing.push("PASSWORD_CHANGE");
  if (!input.twoFactorEnabled) missing.push("TOTP");
  if (input.passkeyCount < 1) missing.push("PASSKEY");
  return { enrolled: missing.length === 0, missing };
}
