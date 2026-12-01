import { passkey } from "@better-auth/passkey";
import type { BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, emailOTP, twoFactor } from "better-auth/plugins";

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
    emailAndPassword: { enabled: true, minPasswordLength: 12 },
    user: {
      additionalFields: {
        status: { type: "string", required: true, defaultValue: "ACTIVE", input: false },
        phoneE164: { type: "string", required: false, input: false },
        profileCompletedAt: { type: "date", required: false, input: false },
        termsAcceptedAt: { type: "date", required: false, input: false },
        termsVersion: { type: "string", required: false, input: false },
        marketingOptIn: { type: "boolean", required: true, defaultValue: false, input: false },
        lastActivityAt: { type: "date", required: false, input: false },
      },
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
      passkey({ rpName: APP_NAME }),
      admin({ defaultRole: "CLIENT", adminRoles: ["ADMIN"] }),
    ],
  } satisfies BetterAuthOptions;
}
