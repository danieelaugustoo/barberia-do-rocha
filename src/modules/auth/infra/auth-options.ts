import { passkey } from "@better-auth/passkey";
import type { BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, captcha, emailOTP, haveIBeenPwned, twoFactor } from "better-auth/plugins";
import * as schema from "@/shared/db/schema";
import { DomainError } from "@/shared/errors";
import type { Clock } from "@/shared/time";
import { normalizeEmail } from "../domain/email";
import { sessionTimes } from "../domain/session-policy";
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
};

/** Valores de mentira só para a CLI de schema, que não executa nada disto. */
export const STUB_DEPS: AuthDeps = {
  sendLoginCode: async () => undefined,
  production: false,
  appUrl: "http://localhost:3000",
  turnstile: { secretKey: "stub" },
  clock: { now: () => new Date(0) },
};

function toApiError(error: unknown): never {
  if (error instanceof DomainError && error.code === "RATE_LIMITED") {
    const retry = Number(error.meta?.retryAfterSeconds ?? 60);
    throw new APIError(
      "TOO_MANY_REQUESTS",
      { message: "Muitos códigos pedidos hoje. Tente amanhã." },
      { "Retry-After": String(retry) },
    );
  }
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
      ipAddress: { ipAddressHeaders: ["x-nf-client-connection-ip"] },
    },
    // O limite é nosso (Upstash, política por rota): o interno é em memória e não vale em serverless.
    rateLimit: { enabled: false },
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
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: {
              ...user,
              email: normalizeEmail(user.email),
              // O servidor decide papel e status; nada vem do navegador.
              role: "CLIENT",
              status: "ACTIVE",
            },
          }),
        },
      },
      session: {
        create: {
          before: async (session) => {
            // Lê direto do banco: o hook também roda fora de um endpoint (sem `ctx`).
            const [user] = await db
              .select({ role: schema.user.role, status: schema.user.status })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            if (!user) throw new APIError("UNAUTHORIZED", { message: "Conta não encontrada." });
            if (user.status !== "ACTIVE")
              throw new APIError("FORBIDDEN", { message: "Conta bloqueada." });
            const role = user.role as Role;
            const { expiresAt, maxExpiresAt } = sessionTimes(role, deps.clock.now());
            const now = deps.clock.now();
            return {
              data: { ...session, createdAt: now, updatedAt: now, expiresAt, maxExpiresAt },
            };
          },
        },
      },
    },
    plugins: [
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: deps.turnstile.secretKey,
        endpoints: ["/email-otp/send-verification-otp", "/sign-in/email"],
        ...(deps.turnstile.verifyUrl ? { siteVerifyURLOverride: deps.turnstile.verifyUrl } : {}),
        // Token emitido para outro site ou outra ação não vale aqui.
        allowedHostnames: [appHost],
        expectedAction: "login",
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: deps.otpExpiresIn ?? 600,
        allowedAttempts: 5,
        storeOTP: "hashed",
        async sendVerificationOTP({ email, otp, type }) {
          if (type !== "sign-in") return;
          try {
            await deps.sendLoginCode(normalizeEmail(email), otp);
          } catch (error) {
            toApiError(error);
          }
        },
      }),
      twoFactor({ issuer: APP_NAME }),
      haveIBeenPwned(),
      passkey({ rpName: APP_NAME }),
      admin({ defaultRole: "CLIENT", adminRoles: ["ADMIN"] }),
    ],
  } satisfies BetterAuthOptions;
}
