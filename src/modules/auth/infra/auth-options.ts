import { passkey } from "@better-auth/passkey";
import type { BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, emailOTP, haveIBeenPwned, twoFactor } from "better-auth/plugins";

type AdapterDb = Parameters<typeof drizzleAdapter>[0];

const APP_NAME = "Barbearia do Rocha";

/**
 * Opções do Better Auth. Ficam numa função pura (sem tocar no banco) para a CLI de geração de
 * schema (db/better-auth.config.ts) e o app usarem exatamente a mesma configuração.
 * Campos sensíveis do usuário têm `input: false`: o cliente nunca os define no cadastro (05, 5.3).
 */
export function authOptions(db: AdapterDb) {
  return {
    appName: APP_NAME,
    database: drizzleAdapter(db, { provider: "pg" }),
    advanced: { database: { generateId: "uuid" } },
    // Senha existe só para admin/barbeiro, criados pela linha de comando (05, 5.3). Cadastro público
    // por senha ficaria aberto a "conta pré-criada": o atacante registra o e-mail da vítima com a senha dele.
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    // O plugin admin traz endpoints que a matriz de permissões proíbe (outro admin só por CLI; sem
    // impersonação). Ficam fora do ar; os demais (listar, banir, revogar sessão) decidimos na fase 2.
    disabledPaths: [
      "/admin/create-user",
      "/admin/set-role",
      "/admin/impersonate-user",
      "/admin/stop-impersonating",
      "/admin/set-user-password",
      "/admin/remove-user",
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
      additionalFields: { maxExpiresAt: { type: "date", required: false, input: false } },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        storeOTP: "hashed",
        // O envio real (Resend, com outbox) entra na fase 2/4.
        async sendVerificationOTP() {
          throw new Error("Envio de código ainda não configurado");
        },
      }),
      twoFactor({ issuer: APP_NAME }),
      haveIBeenPwned(),
      passkey({ rpName: APP_NAME }),
      admin({ defaultRole: "CLIENT", adminRoles: ["ADMIN"] }),
    ],
  } satisfies BetterAuthOptions;
}
