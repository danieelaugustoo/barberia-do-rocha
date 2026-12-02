import { DomainError, type ErrorCode } from "@/shared/errors";
import { clientIp } from "@/shared/http/client-ip";
import { problemFor } from "@/shared/http/problem";
import { readJsonBody } from "@/shared/http/request-body";
import type { AppLogger } from "@/shared/logger";
import type { RateLimiter } from "@/shared/ratelimit";
import { authPolicyFor, isAllowedAuthPath, isCaptchaGuarded } from "../domain/auth-policies";

const MAX_EMAIL_LENGTH = 254;

export type AuthRouteDeps = {
  auth: { handler: (req: Request) => Promise<Response> };
  limiter: Pick<RateLimiter, "check">;
  logger: AppLogger;
  newRequestId: () => string;
  /** Segundos até o teto diário de códigos recomeçar, ou null se há folga. */
  loginCodeGate: () => Promise<number | null>;
};

function problem(
  code: ErrorCode,
  requestId: string,
  meta: Record<string, unknown> = {},
  retryAfter?: number,
): Response {
  const { status, body } = problemFor(code, meta, requestId);
  const headers = new Headers({
    "content-type": "application/problem+json",
    "cache-control": "no-store",
  });
  if (retryAfter !== undefined) headers.set("retry-after", String(retryAfter));
  return new Response(JSON.stringify(body), { status, headers });
}

/** E-mail do corpo, só para montar a chave do limite (o Better Auth lê o corpo de novo, do original). */
async function emailFromBody(req: Request): Promise<string | null> {
  const body = await readJsonBody(req.clone());
  if (typeof body !== "object" || body === null) return null;
  const { email } = body as { email?: unknown };
  return typeof email === "string" && email.length > 0 && email.length <= MAX_EMAIL_LENGTH
    ? email
    : null;
}

/**
 * Entrada pública do Better Auth: aplica o limite da política da rota ANTES de qualquer trabalho
 * caro (captcha, banco, e-mail). Falha do Redis em rota de login = 503 (fecha, não abre).
 */
export function createAuthRouteHandler(deps: AuthRouteDeps) {
  return async function handleAuthRequest(req: Request): Promise<Response> {
    const requestId = deps.newRequestId();
    const url = new URL(req.url);
    // Lista de caminhos permitidos: o que não está nela nunca chega ao Better Auth.
    if (!isAllowedAuthPath(url.pathname)) return problem("NOT_FOUND", requestId);
    const { policy, ids } = authPolicyFor(req.method, url.pathname);
    const ip = clientIp(req.headers);
    try {
      let email: string | null = null;
      if (ids.includes("email") || ids.includes("account")) {
        email = await emailFromBody(req);
        if (email === null) return problem("VALIDATION_FAILED", requestId);
      }
      // Global primeiro e, ao primeiro "não", para: quem já foi barrado não gasta o balde de ninguém.
      // Nos caminhos com captcha só o limite de IP vale aqui; o por e-mail/conta vem depois do captcha.
      const scope = isCaptchaGuarded(url.pathname) ? "ip" : "all";
      const decisions = [
        () => deps.limiter.check("global", { ip }),
        ...(policy === "global"
          ? []
          : [() => deps.limiter.check(policy, { email, account: email, ip }, scope)]),
      ];
      for (const run of decisions) {
        const decision = await run();
        if (decision.allowed) continue;
        if (decision.reason === "UNAVAILABLE") return problem("SERVICE_UNAVAILABLE", requestId);
        return problem(
          "RATE_LIMITED",
          requestId,
          { retryAfterSeconds: decision.retryAfterSeconds },
          decision.retryAfterSeconds,
        );
      }
      if (policy === "otp-request") {
        const wait = await deps.loginCodeGate();
        if (wait !== null)
          return problem("RATE_LIMITED", requestId, { retryAfterSeconds: wait }, wait);
      }
    } catch (error) {
      if (error instanceof DomainError) return problem(error.code, requestId, error.meta);
      deps.logger.error({ requestId }, "falha ao aplicar limite na rota de autenticação");
      return problem("INTERNAL", requestId);
    }

    const res = await deps.auth.handler(req);
    const headers = new Headers(res.headers);
    headers.set("cache-control", "no-store");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}
