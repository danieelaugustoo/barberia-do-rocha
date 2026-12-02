import { z } from "zod";

const optionalText = z.string().min(1).optional();

const baseSchema = z.object({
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
  // Fase 2: e-mail (driver `resend` só na fase 4) e desvio de verificação do CAPTCHA (só em teste).
  EMAIL_DRIVER: z.enum(["fake", "file", "resend"]).default("fake"),
  EMAIL_OUTBOX_FILE: optionalText,
  TURNSTILE_VERIFY_URL: optionalText,
  // Só E2E/teste offline: a checagem de senha vazada (HIBP) consulta a internet.
  TEST_SKIP_PWNED_CHECK: optionalText,
  // Sinais da plataforma (Netlify/Lambda): NODE_ENV tem padrão "development", então sozinho ele
  // falharia aberto se faltasse no runtime.
  NETLIFY: optionalText,
  CONTEXT: optionalText,
  AWS_LAMBDA_FUNCTION_NAME: optionalText,
});

type ProductionSignals = {
  NODE_ENV?: string;
  NETLIFY?: string;
  CONTEXT?: string;
  AWS_LAMBDA_FUNCTION_NAME?: string;
};

/**
 * Produção ou parecido (previews também): NODE_ENV=production, ou qualquer sinal da plataforma.
 * Falha fechado: na dúvida vale o regime estrito (nada de desvio de teste, tudo obrigatório).
 */
export function isProductionLike(env: ProductionSignals): boolean {
  return (
    env.NODE_ENV === "production" ||
    Boolean(env.NETLIFY) ||
    Boolean(env.AWS_LAMBDA_FUNCTION_NAME) ||
    ["production", "deploy-preview", "branch-deploy"].includes(env.CONTEXT ?? "")
  );
}

// Em produção, tudo que protege o login é obrigatório e nada de teste pode estar ligado.
const REQUIRED_IN_PRODUCTION = [
  "BETTER_AUTH_URL",
  "NEXT_PUBLIC_APP_URL",
  "UPSTASH_REDIS_REST_URL",
  "UPSTASH_REDIS_REST_TOKEN",
  "TURNSTILE_SECRET_KEY",
  "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
] as const;
const MIN_SECRET_LENGTH = 32;

const schema = baseSchema.superRefine((env, ctx) => {
  if (!isProductionLike(env)) return;
  const fail = (path: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [path], message });
  for (const name of REQUIRED_IN_PRODUCTION) if (!env[name]) fail(name, "obrigatória em produção");
  for (const name of ["BETTER_AUTH_SECRET", "IP_HASH_SECRET"] as const) {
    if (!env[name] || env[name].length < MIN_SECRET_LENGTH)
      fail(name, "obrigatória, com 32 caracteres ou mais");
  }
  if (env.EMAIL_DRIVER !== "resend") fail("EMAIL_DRIVER", "em produção só `resend`");
  if (env.NEXT_PUBLIC_TURNSTILE_SITE_KEY === "stub")
    fail("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "a chave de teste `stub` é proibida em produção");
  if (env.TEST_SKIP_PWNED_CHECK) fail("TEST_SKIP_PWNED_CHECK", "proibida em produção");
  if (env.TURNSTILE_VERIFY_URL) fail("TURNSTILE_VERIFY_URL", "proibida em produção");
});

export type Env = z.infer<typeof schema>;

/** Valida o ambiente. O erro lista só os NOMES das variáveis, nunca os valores. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((i) => i.path.join(".") || "(raiz)"))];
  throw new Error(`Variáveis de ambiente ausentes ou inválidas: ${names.join(", ")}`);
}
