import { passkey } from "@better-auth/passkey";
import type { BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, captcha, emailOTP, haveIBeenPwned, twoFactor } from "better-auth/plugins";
import * as schema from "@/shared/db/schema";
import { DomainError } from "@/shared/errors";
import type { AppLogger } from "@/shared/logger";
import type { Clock } from "@/shared/time";
import { normalizeEmail } from "../domain/email";
import type { StaffEvents } from "../application/staff-events";
import { NOOP_STAFF_EVENTS } from "../application/staff-events";
import { CAPTCHA_PATHS } from "../domain/auth-policies";
import { sessionTimes } from "../domain/session-policy";
import { OBSERVED_PATHS } from "../domain/staff-events";
import type { Role } from "../domain/session-types";

type AuthDb = NodePgDatabase<typeof schema>;

const APP_NAME = "Barbearia do Rocha";
const THIRTY_DAYS = 30 * 24 * 3600;

/** O que muda entre o app, os testes e a CLI de geração de schema. */
export type AuthDeps = {
  /** Envia o código de login (teto diário, e-mail). Lança DomainError se não puder. */
  sendLoginCode: (email: string, code: string) => Promise<void>;
  /** Em produção: cookies `__Host-`, captcha real, sem desvios de teste. */
  production: boolean;
  /** Origem pública do app (https://…); entra em trustedOrigins e no hostname do captcha. */
  appUrl: string;
  turnstile: { secretKey: string; verifyUrl?: string };
  clock: Clock;
  otpExpiresIn?: number;
  /** Checagem de senha vazada (HIBP). Só testes offline a desligam; produção recusa o desvio. */
  pwnedCheck: boolean;
  /** Alertas e auditoria de funcionários (dispositivo novo, mudanças de segurança, falhas de login). */
  staffEvents: StaffEvents;
  /** Logger do app: o do Better Auth passa por ele, sem os argumentos. */
  logger: AppLogger;
  /** Limite por e-mail/conta, depois do captcha. Lança DomainError (429/503) se recusa. */
  limitIdentity: (path: string, email: string) => Promise<void>;
};

/** Valores de mentira só para a CLI de schema, que não executa nada disto. */
export const STUB_DEPS: AuthDeps = {
  sendLoginCode: async () => undefined,
  production: false,
  appUrl: "http://localhost:3000",
  turnstile: { secretKey: "stub" },
  clock: { now: () => new Date(0) },
  logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
  limitIdentity: async () => undefined,
  staffEvents: NOOP_STAFF_EVENTS,
  pwnedCheck: true,
};

function toApiError(error: unknown, message = "Muitas tentativas. Tente mais tarde."): never {
  if (error instanceof DomainError && error.code === "RATE_LIMITED") {
    const retry = Number(error.meta?.retryAfterSeconds ?? 60);
    throw new APIError(
      "TOO_MANY_REQUESTS",
      { message, code: "RATE_LIMITED" },
      { "Retry-After": String(retry) },
    );
  }
  if (error instanceof DomainError && error.code === "SERVICE_UNAVAILABLE")
    throw new APIError("SERVICE_UNAVAILABLE", {
      message: "Serviço indisponível. Tente em instantes.",
      code: "SERVICE_UNAVAILABLE",
    });
  throw error;
}

/**
 * Opções do Better Auth. Função pura (sem tocar no banco) para a CLI de geração de schema
 * (db/better-auth.config.ts) e o app usarem a mesma configuração.
 * Campos sensíveis do usuário têm `input: false`: o cliente nunca os define (05, 5.3).
 */
export function authOptions(db: AuthDb, deps: AuthDeps) {
  const appHost = new URL(deps.appUrl).hostname;
  return {
    appName: APP_NAME,
    database: drizzleAdapter(db, { provider: "pg" }),
    trustedOrigins: [deps.appUrl],
    advanced: {
      database: { generateId: "uuid" },
      // `__Host-` exige Secure, Path=/ e sem Domain; só em produção (HTTPS). Em dev o prefixo
      // quebraria o login em http://localhost.
      ...(deps.production
        ? {
            cookiePrefix: "__Host-",
            useSecureCookies: false,
            defaultCookieAttributes: {
              secure: true,
              httpOnly: true,
              sameSite: "lax" as const,
              path: "/",
            },
          }
        : {}),
      // IP só pelo header confiável da plataforma (nunca X-Forwarded-For cru).
      ipAddress: { ipAddressHeaders: ["x-nf-client-connection-ip"], disableIpTracking: true },
    },
    // O limite é nosso (Upstash, política por rota): o interno é em memória e não vale em serverless.
    rateLimit: { enabled: false },
    // O logger padrão imprime objetos de erro inteiros (consulta com parâmetros, destinatário do
    // e-mail). Aqui só a mensagem passa, pelo logger do app.
    logger: {
      // Os argumentos extras que o Better Auth passa depois da mensagem são descartados de propósito.
      log: (level: "debug" | "info" | "success" | "warn" | "error", message: string) => {
        if (level === "debug") return;
        deps.logger[level === "success" ? "info" : level]({}, message);
      },
    },
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    disabledPaths: [
      "/admin/create-user",
      "/admin/set-role",
      "/admin/impersonate-user",
      "/admin/stop-impersonating",
      "/admin/set-user-password",
      "/admin/remove-user",
      "/admin/ban-user",
      "/admin/unban-user",
      "/update-user",
      "/verify-email",
      "/change-email",
      "/request-email-change",
      "/request-password-reset",
      "/reset-password",
      "/forget-password/email-otp",
      "/email-otp/check-verification-otp",
      // Plugin emailOTP: redefinir senha, verificar e trocar e-mail por código (cria conta de senha
      // para quem não tem e dá tomada de conta). Só o código de entrada fica ligado.
      "/email-otp/request-password-reset",
      "/email-otp/reset-password",
      "/email-otp/verify-email",
      "/email-otp/change-email",
      "/email-otp/request-email-change",
      // Plugin admin: papel e dados de conta só pela linha de comando e por código nosso.
      "/admin/update-user",
      "/admin/list-users",
      "/admin/get-user",
      "/admin/list-user-sessions",
      "/admin/revoke-user-session",
      "/admin/revoke-user-sessions",
      "/admin/has-permission",
    ],
    user: {
      additionalFields: {
        status: { type: "string", required: true, defaultValue: "ACTIVE", input: false },
        phoneE164: { type: "string", required: false, input: false },
        profileCompletedAt: { type: "date", required: false, input: false },
        termsAcceptedAt: { type: "date", required: false, input: false },
        termsVersion: { type: "string", required: false, input: false },
        marketingOptIn: { type: "boolean", required: true, defaultValue: false, input: false },
        lastActivityAt: { type: "date", required: false, input: false },
        mustChangePassword: { type: "boolean", required: true, defaultValue: false, input: false },
      },
    },
    session: {
      expiresIn: THIRTY_DAYS,
      // Quem desliza a sessão é a nossa camada (política por papel); o deslize do Better Auth não.
      disableSessionRefresh: true,
      // Ação sensível exige login recente (step-up): 10 minutos.
      freshAge: 600,
      additionalFields: { maxExpiresAt: { type: "date", required: false, input: false } },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/change-password") return;
        const { currentPassword, newPassword } = (ctx.body ?? {}) as {
          currentPassword?: unknown;
          newPassword?: unknown;
        };
        // "Trocar" pela mesma senha só renovaria a sessão e apagaria a obrigação de troca.
        if (typeof newPassword === "string" && newPassword === currentPassword)
          throw new APIError("BAD_REQUEST", {
            message: "A nova senha precisa ser diferente da atual.",
            code: "PASSWORD_UNCHANGED",
          });
      }),
      // Falhas de login e mudanças de segurança de funcionários (auditoria e aviso por e-mail).
      after: createAuthMiddleware(async (ctx) => {
        if (!OBSERVED_PATHS.includes(ctx.path)) return;
        const returned = ctx.context.returned;
        const failed = isAPIError(returned) || returned instanceof Error;
        const body = (ctx.body ?? {}) as { email?: unknown };
        await deps.staffEvents.endpointFinished({
          path: ctx.path,
          ok: !failed,
          status: isAPIError(returned) ? returned.statusCode : failed ? 500 : 200,
          userId: ctx.context.session?.user.id ?? ctx.context.newSession?.user.id ?? null,
          email: typeof body.email === "string" ? body.email : null,
          headers: ctx.headers ?? ctx.request?.headers,
        });
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              email: normalizeEmail(user.email),
              // Nome e imagem só entram pelo cadastro (ProfileInput); o corpo do login não os define.
              name: "",
              image: null,
              // O servidor decide papel e status; nada vem do navegador.
              role: "CLIENT",
              status: "ACTIVE",
            },
          }),
        },
      },
      session: {
        create: {
          before: async (session, ctx) => {
            // Lê direto do banco: o hook também roda fora de um endpoint (sem `ctx`).
            const [user] = await db
              .select({ role: schema.user.role, status: schema.user.status })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            if (!user) throw new APIError("UNAUTHORIZED", { message: "Conta não encontrada." });
            if (user.status !== "ACTIVE")
              throw new APIError("FORBIDDEN", { message: "Conta bloqueada." });
            const role = user.role as Role;
            // Segunda camada do C1: mesmo com um código válido (era cliente quando pediu), a sessão
            // de funcionário não nasce pelo caminho do código de e-mail.
            if (role !== "CLIENT" && ctx?.path === "/sign-in/email-otp")
              throw new APIError("UNAUTHORIZED", {
                message: "Código incorreto.",
                code: "INVALID_OTP",
              });
            const now = deps.clock.now();
            const times = sessionTimes(role, now);
            // Sessão que SUBSTITUI outra (troca de senha, ativar 2FA) herda o início e o teto da
            // antiga: senão a senha sozinha renovaria o frescor (step-up) e as 8 h.
            const previous = ctx?.context?.session?.session as
              { createdAt: Date; maxExpiresAt?: Date | null } | undefined;
            const createdAt = previous?.createdAt ?? now;
            const maxExpiresAt = previous ? (previous.maxExpiresAt ?? null) : times.maxExpiresAt;
            const expiresAt =
              maxExpiresAt && times.expiresAt > maxExpiresAt ? maxExpiresAt : times.expiresAt;
            return {
              data: {
                ...session,
                createdAt,
                updatedAt: now,
                expiresAt,
                maxExpiresAt,
                // IP e User-Agent não ficam no banco (LGPD): o alerta de dispositivo lê o cabeçalho na hora.
                ipAddress: null,
                userAgent: null,
              },
            };
          },
          // Depois do commit: dispositivo novo e auditoria do login de funcionário. O contexto do
          // endpoint (e os cabeçalhos) só existe quando o login veio de uma requisição.
          after: async (session, ctx) => {
            await deps.staffEvents.sessionCreated({
              userId: session.userId,
              headers: ctx?.headers ?? ctx?.request?.headers,
              path: ctx?.path,
            });
          },
        },
      },
    },
    plugins: [
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: deps.turnstile.secretKey,
        endpoints: [...CAPTCHA_PATHS],
        ...(deps.turnstile.verifyUrl ? { siteVerifyURLOverride: deps.turnstile.verifyUrl } : {}),
        // Token emitido para outro site ou outra ação não vale aqui.
        allowedHostnames: [appHost],
        expectedAction: "login",
      }),
      // Vem DEPOIS do captcha (os hooks rodam na ordem dos plugins): o limite por e-mail/conta só
      // conta quem passou nele, para um anônimo não travar o login de outra pessoa.
      {
        id: "identity-limit",
        hooks: {
          before: [
            {
              matcher: (ctx) => (CAPTCHA_PATHS as readonly string[]).includes(ctx.path ?? ""),
              handler: createAuthMiddleware(async (ctx) => {
                const { email } = (ctx.body ?? {}) as { email?: unknown };
                if (typeof email !== "string") return;
                try {
                  await deps.limitIdentity(ctx.path, email);
                } catch (error) {
                  toApiError(error);
                }
              }),
            },
          ],
        },
      },
      emailOTP({
        otpLength: 6,
        expiresIn: deps.otpExpiresIn ?? 600,
        allowedAttempts: 5,
        storeOTP: "hashed",
        async sendVerificationOTP({ email, otp, type }) {
          if (type !== "sign-in") return;
          // Funcionário nunca entra por código de e-mail (sem senha, TOTP nem passkey): não se envia
          // o código. A resposta ao navegador é a mesma de qualquer e-mail (anti-enumeração).
          const [target] = await db
            .select({ role: schema.user.role })
            .from(schema.user)
            .where(eq(schema.user.email, normalizeEmail(email)));
          if (target && target.role !== "CLIENT") return;
          try {
            await deps.sendLoginCode(normalizeEmail(email), otp);
          } catch (error) {
            toApiError(error);
          }
        },
      }),
      // `trustDevice` deixaria o funcionário pular o segundo fator por 30 dias nesse navegador, o
      // que contradiz a sessão de 8 h: com 1 s de validade o recurso não faz nada.
      twoFactor({ issuer: APP_NAME, trustDeviceMaxAge: 1 }),
      haveIBeenPwned({ enabled: deps.pwnedCheck }),
      passkey({ rpName: APP_NAME }),
      admin({ defaultRole: "CLIENT", adminRoles: ["ADMIN"] }),
    ],
  } satisfies BetterAuthOptions;
}
