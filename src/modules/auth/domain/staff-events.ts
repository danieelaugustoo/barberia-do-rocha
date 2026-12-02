export type SecurityChange =
  | "PASSWORD"
  | "PASSKEY_ADDED"
  | "PASSKEY_REMOVED"
  | "TWO_FACTOR_ENABLED"
  | "TWO_FACTOR_DISABLED"
  | "RECOVERY_CODES";

/** Caminhos do Better Auth que, com sucesso, mudam a segurança da conta (08, 8.1; 05, 5.12). */
const SECURITY_CHANGES = new Map<string, SecurityChange>(
  Object.entries({
    "/change-password": "PASSWORD",
    "/two-factor/enable": "TWO_FACTOR_ENABLED",
    "/two-factor/disable": "TWO_FACTOR_DISABLED",
    "/two-factor/generate-backup-codes": "RECOVERY_CODES",
    "/passkey/verify-registration": "PASSKEY_ADDED",
    "/passkey/delete-passkey": "PASSKEY_REMOVED",
  } as const),
);

export function securityChangeFor(path: string): SecurityChange | null {
  return SECURITY_CHANGES.get(path) ?? null;
}

/** Tentativas de entrada de funcionário: a falha vai para a auditoria (`audit_log`). */
const LOGIN_ATTEMPTS = new Map<string, "auth.login_failed" | "auth.second_factor_failed">(
  Object.entries({
    "/sign-in/email": "auth.login_failed",
    "/two-factor/verify-totp": "auth.second_factor_failed",
    "/two-factor/verify-backup-code": "auth.second_factor_failed",
    "/passkey/verify-authentication": "auth.second_factor_failed",
  } as const),
);

export function loginAttemptActionFor(path: string) {
  return LOGIN_ATTEMPTS.get(path) ?? null;
}

/** Todos os caminhos que os ganchos `after` do Better Auth observam. */
export const OBSERVED_PATHS = [...SECURITY_CHANGES.keys(), ...LOGIN_ATTEMPTS.keys()];
