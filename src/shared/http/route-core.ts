import { z } from "zod";
import type { AuthedSession, SessionOpts } from "@/modules/auth";
import { DomainError } from "../errors";
import type { AppLogger } from "../logger";
import { POLICIES, type PolicyName, type RateLimiter } from "../ratelimit";
import type { Clock } from "../time";
import { clientIp } from "./client-ip";
import { problemFor, type FieldError } from "./problem";
import { readJsonBody } from "./request-body";

z.config(z.locales.ptBR()); // mensagens de validação em português

export type RouteDeps = {
  /** Lança DomainError (UNAUTHENTICATED, FORBIDDEN, ACCOUNT_BLOCKED, PROFILE_INCOMPLETE, ENROLLMENT_REQUIRED, STEP_UP_REQUIRED). */
  requireSession: (headers: Headers, opts: SessionOpts) => Promise<AuthedSession>;
  limiter: Pick<RateLimiter, "check">;
  clock: Clock;
  logger: AppLogger;
  /** Origem do app (https://host), sem barra final. */
  appOrigin: string;
  newRequestId: () => string;
};

export type RouteConfig<BS extends z.ZodType, QS extends z.ZodType> = {
  /** Template da rota, sem ids, para o log de acesso (ex.: /api/v1/appointments/:id). */
  route: string;
  auth: "public" | "client" | "barber" | "admin";
  stepUp?: boolean;
  rateLimit?: PolicyName;
  allowIncompleteProfile?: boolean;
  allowUnenrolledStaff?: boolean;
  body?: BS;
  query?: QS;
};

export type HandlerArgs<BS extends z.ZodType, QS extends z.ZodType> = {
  session: AuthedSession | null;
  body: z.output<BS>;
  query: z.output<QS>;
  ctx: { requestId: string; ip: string | null; clock: Clock; logger: AppLogger };
};

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const ROLES = { client: ["CLIENT"], barber: ["BARBER", "ADMIN"], admin: ["ADMIN"] } as const;

function checkOrigin(req: Request, appOrigin: string) {
  const origin = req.headers.get("origin");
  if (origin !== null) {
    if (origin !== appOrigin) throw new DomainError("CSRF_REJECTED");
    return;
  }
  if (req.headers.get("sec-fetch-site") !== "same-origin") throw new DomainError("CSRF_REJECTED");
}

function fieldErrors(error: z.ZodError): FieldError[] {
  const out: FieldError[] = [];
  for (const issue of error.issues) {
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys)
        out.push({ field: [...issue.path, key].join("."), message: "Campo não permitido" });
    } else {
      out.push({ field: issue.path.join("."), message: issue.message });
    }
  }
  return out;
}

/**
 * Pipeline padrão de toda rota (04, 4.1), na ordem fixa: requestId, origem (CSRF), corpo, sessão e
 * papel (e step-up), limite de tentativas, validação, handler, erros, log de acesso, no-store.
 * A idempotência entra na fase 3.
 */
export function createRouteFactory(deps: RouteDeps) {
  return function withRoute<
    BS extends z.ZodType = z.ZodUndefined,
    QS extends z.ZodType = z.ZodUndefined,
  >(
    config: RouteConfig<BS, QS>,
    handler: (args: HandlerArgs<BS, QS>) => Promise<unknown>,
  ): (req: Request) => Promise<Response> {
    // Política por usuário numa rota sem sessão falharia aberta em silêncio: recusa na montagem.
    if (
      config.rateLimit &&
      config.auth === "public" &&
      POLICIES[config.rateLimit].rules.some((r) => r.by === "user")
    )
      throw new Error(`rateLimit "${config.rateLimit}" exige sessão (auth: "public")`);
    return async (req) => {
      const startedAt = deps.clock.now().getTime();
      const requestId = deps.newRequestId();
      let userId: string | undefined;

      const problem = (
        code: Parameters<typeof problemFor>[0],
        meta: Record<string, unknown> = {},
        errors?: FieldError[],
        headers?: Record<string, string>,
      ) => {
        const { status, body } = problemFor(code, meta, requestId, errors);
        return Response.json(body, {
          status,
          headers: { "content-type": "application/problem+json", ...headers },
        });
      };

      const run = async (): Promise<Response> => {
        try {
          if (MUTATING.has(req.method)) checkOrigin(req, deps.appOrigin);
          const rawBody = await readJsonBody(req);

          let session: AuthedSession | null = null;
          if (config.auth !== "public") {
            session = await deps.requireSession(req.headers, {
              roles: [...ROLES[config.auth]],
              allowIncompleteProfile: config.allowIncompleteProfile === true,
              allowUnenrolledStaff: config.allowUnenrolledStaff === true,
              fresh: config.stepUp === true,
            });
            userId = session.userId;
          }

          const ip = clientIp(req.headers);
          // Global (por IP) primeiro e, ao primeiro "não", para: quem já foi barrado não gasta o
          // balde do usuário da rota.
          const checks: (() => ReturnType<RouteDeps["limiter"]["check"]>)[] = [
            () => deps.limiter.check("global", { ip }),
            ...(config.rateLimit
              ? [
                  () =>
                    deps.limiter.check(config.rateLimit as PolicyName, {
                      user: session?.userId,
                      ip,
                    }),
                ]
              : []),
          ];
          for (const run of checks) {
            const d = await run();
            if (d.allowed) continue;
            if (d.reason === "UNAVAILABLE") return problem("SERVICE_UNAVAILABLE");
            return problem("RATE_LIMITED", { retryAfterSeconds: d.retryAfterSeconds }, undefined, {
              "retry-after": String(d.retryAfterSeconds),
            });
          }

          const errors: FieldError[] = [];
          let body: unknown;
          let query: unknown;
          if (config.query) {
            const parsed = config.query.safeParse(
              Object.fromEntries(new URL(req.url).searchParams),
            );
            if (parsed.success) query = parsed.data;
            else errors.push(...fieldErrors(parsed.error));
          }
          if (config.body) {
            const parsed = config.body.safeParse(rawBody);
            if (parsed.success) body = parsed.data;
            else errors.push(...fieldErrors(parsed.error));
          }
          if (errors.length > 0) return problem("VALIDATION_FAILED", {}, errors);

          const result = await handler({
            session,
            body: body as z.output<BS>,
            query: query as z.output<QS>,
            ctx: { requestId, ip, clock: deps.clock, logger: deps.logger },
          });
          return result instanceof Response ? result : Response.json(result ?? {});
        } catch (error) {
          if (error instanceof DomainError) return problem(error.code, error.meta ?? {});
          const e = error as {
            name?: string;
            code?: unknown;
            stack?: string;
            cause?: { code?: unknown };
          };
          // Nunca a mensagem (pode trazer SQL e parâmetros, com dado pessoal): só o tipo, o código
          // (o do Postgres vem em `cause`) e as linhas "at" da pilha, que não carregam a mensagem.
          deps.logger.error(
            {
              requestId,
              route: config.route,
              errorName: e.name,
              errorCode: e.cause?.code ?? e.code,
              frames: e.stack
                ?.split("\n")
                .filter((l) => l.startsWith("    at "))
                .slice(0, 7),
            },
            "erro inesperado",
          );
          return problem("INTERNAL");
        }
      };

      const raw = await run();
      const headers = new Headers(raw.headers);
      headers.set("X-Request-Id", requestId);
      headers.set("Cache-Control", "no-store");
      const response = new Response(raw.body, {
        status: raw.status,
        statusText: raw.statusText,
        headers,
      });
      deps.logger.info(
        {
          requestId,
          method: req.method,
          route: config.route,
          status: response.status,
          latencyMs: deps.clock.now().getTime() - startedAt,
          userId,
        },
        "request",
      );
      return response;
    };
  };
}
