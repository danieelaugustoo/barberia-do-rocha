import "server-only";
import { Redis } from "@upstash/redis";
import { betterAuth } from "better-auth";
import { createAuthRouteHandler } from "@/modules/auth/application/auth-route";
import {
  createLoginCodeGate,
  createLoginCodeSender,
  OTP_DAILY_CAP_DEFAULT,
} from "@/modules/auth/application/login-code";
import { authOptions } from "@/modules/auth/infra/auth-options";
import { db } from "@/shared/db/client";
import { settings } from "@/shared/db/schema";
import { createEmailSender } from "@/shared/email";
import { env } from "@/shared/env";
import { createLogger } from "@/shared/logger";
import { MemoryRedis, RateLimiter, UpstashRedisAdapter, type RedisLike } from "@/shared/ratelimit";
import { systemClock } from "@/shared/time/clock";

/**
 * Composição do app. Tudo é preguiçoso: nada lê variável de ambiente nem abre conexão ao importar
 * (o `next build` importa as rotas sem as variáveis de produção).
 */
function build() {
  const production = env.NODE_ENV === "production";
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
  return { auth, limiter, logger, clock, emailSender, handleAuthRequest };
}

let instance: ReturnType<typeof build> | undefined;
export function getContainer() {
  return (instance ??= build());
}
