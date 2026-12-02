import type { PolicyName } from "@/shared/ratelimit";

export type AuthPolicy = { policy: PolicyName; ids: ("email" | "account" | "ip")[] };

const BY_PATH: Record<string, AuthPolicy> = {
  "/email-otp/send-verification-otp": { policy: "otp-request", ids: ["email", "ip"] },
  "/sign-in/email-otp": { policy: "otp-verify", ids: ["email", "ip"] },
  "/sign-in/email": { policy: "admin-login", ids: ["account", "ip"] },
  "/two-factor/verify-totp": { policy: "admin-second-factor", ids: ["ip"] },
  "/two-factor/verify-backup-code": { policy: "admin-second-factor", ids: ["ip"] },
  "/passkey/verify-authentication": { policy: "admin-second-factor", ids: ["ip"] },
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
