import { z } from "zod";

const optionalText = z.string().min(1).optional();

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
  // Fases seguintes: viram obrigatórias quando forem usadas (10, 10.2).
  DATABASE_MIGRATION_URL: optionalText,
  BETTER_AUTH_SECRET: optionalText,
  BETTER_AUTH_URL: optionalText,
  NEXT_PUBLIC_APP_URL: optionalText,
  RESEND_API_KEY: optionalText,
  EMAIL_FROM: optionalText,
  EMAIL_ALLOWLIST: optionalText,
  UPSTASH_REDIS_REST_URL: optionalText,
  UPSTASH_REDIS_REST_TOKEN: optionalText,
  TURNSTILE_SECRET_KEY: optionalText,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalText,
  SENTRY_DSN: optionalText,
  NEXT_PUBLIC_SENTRY_DSN: optionalText,
  SENTRY_AUTH_TOKEN: optionalText,
  IP_HASH_SECRET: optionalText,
});

export type Env = z.infer<typeof schema>;

/** Valida o ambiente. O erro lista só os NOMES das variáveis, nunca os valores. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((i) => i.path.join(".") || "(raiz)"))];
  throw new Error(`Variáveis de ambiente ausentes ou inválidas: ${names.join(", ")}`);
}
