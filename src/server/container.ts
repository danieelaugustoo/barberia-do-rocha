import "server-only";
import { Redis } from "@upstash/redis";
import { betterAuth } from "better-auth";
import { requireSession } from "@/modules/auth/application/require-session";
import { completeProfile } from "@/modules/clients";
import { createClientRepo } from "@/modules/clients/infra/client-repo";
import { createAuthRouteHandler } from "@/modules/auth/application/auth-route";
import {
  createLoginCodeGate,
  createLoginCodeSender,
  OTP_DAILY_CAP_DEFAULT,
} from "@/modules/auth/application/login-code";
import { createIdentityLimiter } from "@/modules/auth/application/identity-limit";
import { recordAudit } from "@/modules/audit";
import { createStaffEvents, createEmailStaffNotifier } from "@/modules/auth";
import { createDeviceRepo } from "@/modules/auth/infra/device-repo";
import { authOptions } from "@/modules/auth/infra/auth-options";
import { createSessionRepo } from "@/modules/auth/infra/session-repo";
import { db } from "@/shared/db/client";
import { settings } from "@/shared/db/schema";
import { createEmailSender } from "@/shared/email";
import { env, isProductionLike } from "@/shared/env";
import { createRouteFactory } from "@/shared/http/route-core";
import { createLogger } from "@/shared/logger";
import { MemoryRedis, RateLimiter, UpstashRedisAdapter, type RedisLike } from "@/shared/ratelimit";
import { systemClock } from "@/shared/time/clock";

/**
 * Composição do app. Tudo é preguiçoso: nada lê variável de ambiente nem abre conexão ao importar
 * (o `next build` importa as rotas sem as variáveis de produção).
 */
function build() {
  const production = isProductionLike(env);
  const logger = createLogger();
  const clock = systemClock;

  let redis: RedisLike;
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    redis = new UpstashRedisAdapter(
      new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN }),
    );
  } else if (!production) {
    redis = new MemoryRedis(clock);
  } else {
    throw new Error("Redis obrigatório em produção");
  }

  const hmacSecret = env.IP_HASH_SECRET ?? "dev-only-ip-hash-secret-0123456789abcdef";
  const limiter = new RateLimiter({
    redis,
    clock,
    hmacSecret,
    onError: (error, policy) => logger.error({ policy, err: String(error) }, "falha no Redis"),
  });
  const emailSender = createEmailSender(env);

  const getDailyCap = async () => {
    const [row] = await db.select({ cap: settings.otpDailyCap }).from(settings).limit(1);
    return row?.cap ?? OTP_DAILY_CAP_DEFAULT;
  };
  const sendLoginCode = createLoginCodeSender({ emailSender, limiter, getDailyCap, logger, clock });
  const loginCodeGate = createLoginCodeGate({ limiter, getDailyCap, clock });

  const appUrl = env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const staffEvents = createStaffEvents({
    devices: createDeviceRepo(db),
    notifier: createEmailStaffNotifier({ emailSender, appUrl }),
    audit: (entry) => recordAudit(db, entry, { hmacSecret }),
    hmacSecret,
    clock,
    logger,
  });
  const auth = betterAuth({
    ...authOptions(db, {
      sendLoginCode,
      production,
      appUrl,
      turnstile: {
        secretKey: env.TURNSTILE_SECRET_KEY ?? "dev-only",
        verifyUrl: env.TURNSTILE_VERIFY_URL,
      },
      clock,
      logger,
      limitIdentity: createIdentityLimiter({ limiter }),
      staffEvents,
      pwnedCheck: !env.TEST_SKIP_PWNED_CHECK,
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL ?? appUrl,
  });

  const handleAuthRequest = createAuthRouteHandler({
    auth,
    limiter,
    logger,
    newRequestId: () => crypto.randomUUID(),
    loginCodeGate,
  });
  const sessionRepo = createSessionRepo(db);
  const clientRepo = createClientRepo(db);
  const sessionDeps = { auth, repo: sessionRepo, clock };
  const withRoute = createRouteFactory({
    requireSession: (headers, opts) => requireSession(headers, opts, sessionDeps),
    limiter,
    clock,
    logger,
    appOrigin: new URL(appUrl).origin,
    newRequestId: () => crypto.randomUUID(),
  });
  return {
    auth,
    limiter,
    logger,
    clock,
    emailSender,
    handleAuthRequest,
    withRoute,
    services: {
      completeProfile: (
        ...args: Parameters<typeof completeProfile> extends [unknown, ...infer R] ? R : never
      ) => completeProfile({ repo: clientRepo }, ...args),
    },
    sessionDeps,
    revokeAllSessions: sessionRepo.revokeAllSessions,
    revokeOtherSessions: sessionRepo.revokeOtherSessions,
  };
}

let instance: ReturnType<typeof build> | undefined;
export function getContainer() {
  return (instance ??= build());
}
