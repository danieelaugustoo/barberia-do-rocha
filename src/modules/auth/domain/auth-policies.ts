import type { PolicyName } from "@/shared/ratelimit";

export type AuthPolicy = { policy: PolicyName; ids: ("email" | "account" | "ip")[] };

const BY_PATH: Record<string, AuthPolicy> = {
  "/email-otp/send-verification-otp": { policy: "otp-request", ids: ["email", "ip"] },
  "/sign-in/email-otp": { policy: "otp-verify", ids: ["email", "ip"] },
  "/sign-in/email": { policy: "admin-login", ids: ["account", "ip"] },
  "/two-factor/verify-totp": { policy: "admin-second-factor", ids: ["ip"] },
  "/two-factor/verify-backup-code": { policy: "admin-second-factor", ids: ["ip"] },
  "/passkey/verify-authentication": { policy: "admin-second-factor", ids: ["ip"] },
  // Conferem a senha: com uma sessão roubada seriam um oráculo de senha fora do `admin-login`.
  "/change-password": { policy: "admin-second-factor", ids: ["ip"] },
  "/two-factor/enable": { policy: "admin-second-factor", ids: ["ip"] },
  "/two-factor/disable": { policy: "admin-second-factor", ids: ["ip"] },
  "/two-factor/get-totp-uri": { policy: "admin-second-factor", ids: ["ip"] },
  "/two-factor/generate-backup-codes": { policy: "admin-second-factor", ids: ["ip"] },
};

const GLOBAL: AuthPolicy = { policy: "global", ids: ["ip"] };

/**
 * Política de limite de cada rota do Better Auth. O padrão é `global` por IP: nenhum caminho,
 * conhecido ou novo, fica sem limite. Só POST entra nas políticas de login.
 */
export function authPolicyFor(method: string, path: string): AuthPolicy {
  if (method.toUpperCase() !== "POST") return GLOBAL;
  const normalized = path
    .toLowerCase()
    .replace(/^\/api\/auth(?=\/)/, "")
    .replace(/\/+$/, "");
  return BY_PATH[normalized] ?? GLOBAL;
}

/**
 * Caminhos do Better Auth que o app usa. Tudo fora desta lista responde 404 antes de chegar ao
 * Better Auth: uma rota nova de plugin (ou de uma atualização) nasce desligada, nunca exposta.
 * Comparação exata: maiúsculas, barra final e `//` não passam.
 */
const ALLOWED_PATHS = new Set([
  "/email-otp/send-verification-otp",
  "/sign-in/email-otp",
  "/sign-in/email",
  "/sign-out",
  "/get-session",
  "/change-password",
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/get-totp-uri",
  "/two-factor/verify-totp",
  "/two-factor/generate-backup-codes",
  "/two-factor/verify-backup-code",
  "/passkey/generate-register-options",
  "/passkey/verify-registration",
  "/passkey/generate-authenticate-options",
  "/passkey/verify-authentication",
  "/passkey/list-user-passkeys",
  "/passkey/delete-passkey",
  "/passkey/update-passkey",
]);

export function isAllowedAuthPath(path: string): boolean {
  return ALLOWED_PATHS.has(path.replace(/^\/api\/auth(?=\/)/, ""));
}

/** Caminhos protegidos por captcha (Turnstile). O limite por e-mail/conta só conta depois dele. */
export const CAPTCHA_PATHS = ["/email-otp/send-verification-otp", "/sign-in/email"] as const;

export function isCaptchaGuarded(path: string): boolean {
  return (CAPTCHA_PATHS as readonly string[]).includes(path.replace(/^\/api\/auth(?=\/)/, ""));
}
