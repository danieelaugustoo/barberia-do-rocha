import { tmpdir } from "node:os";
import { join } from "node:path";

export const PORT = 3100;
export const APP_URL = `http://localhost:${PORT}`;
/** Banco só do E2E (o setup o recria): nunca o de dev nem o de produção. */
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/barbearia_e2e_test";
/** "Caixa de saída" dos e-mails: o app grava (driver `file`), o teste lê o código aqui. */
export const OUTBOX = join(tmpdir(), "barbearia-e2e-outbox.jsonl");

/** Variáveis do servidor de teste (valores de mentira, gerados só para o E2E). */
export function serverEnv(): Record<string, string> {
  return {
    DATABASE_URL: E2E_DATABASE_URL,
    BETTER_AUTH_SECRET: "e2e-better-auth-".padEnd(40, "x"),
    BETTER_AUTH_URL: APP_URL,
    NEXT_PUBLIC_APP_URL: APP_URL,
    IP_HASH_SECRET: "e2e-ip-hash-".padEnd(40, "y"),
    EMAIL_DRIVER: "file",
    EMAIL_OUTBOX_FILE: OUTBOX,
    TEST_SKIP_PWNED_CHECK: "1", // sem internet no teste
    TURNSTILE_SECRET_KEY: "stub",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "stub",
    TURNSTILE_VERIFY_URL: `${APP_URL}/api/dev/turnstile-verify`,
  };
}
