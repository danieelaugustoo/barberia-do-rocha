import { DomainError } from "@/shared/errors";
import type { RateLimiter } from "@/shared/ratelimit";
import { authPolicyFor } from "../domain/auth-policies";

/**
 * Limite por e-mail/conta, aplicado DEPOIS do captcha: quem não passou no captcha nunca gasta o
 * balde de outra pessoa. Devolve null se passa; lança DomainError se recusa (429 ou 503).
 */
export function createIdentityLimiter(deps: { limiter: Pick<RateLimiter, "check"> }) {
  return async function limitIdentity(path: string, email: string): Promise<void> {
    const { policy } = authPolicyFor("POST", path);
    if (policy === "global") return;
    const decision = await deps.limiter.check(
      policy,
      { email, account: email, ip: null },
      "identity",
    );
    if (decision.allowed) return;
    if (decision.reason === "UNAVAILABLE") throw new DomainError("SERVICE_UNAVAILABLE");
    throw new DomainError("RATE_LIMITED", { retryAfterSeconds: decision.retryAfterSeconds });
  };
}
