import { z } from "zod";
import { normalizeBrPhone } from "./phone";

/** Versão dos termos que o cliente aceita; vem do servidor, nunca do navegador. */
export const TERMS_VERSION = "2026-12";

/**
 * Corpo de POST /api/v1/me/profile. Estrito: papel, status, e-mail, dono e versão dos termos não
 * entram (o servidor decide). Nome sem caractere de controle (quebra de linha, NUL).
 */
export const ProfileInput = z.strictObject({
  name: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[^\p{C}]+$/u, "Use só letras, números e pontuação comum."),
  phone: z
    .string()
    .max(20)
    .refine(
      (v) => normalizeBrPhone(v) !== null,
      "Informe um celular com DDD, como (11) 91234-5678.",
    ),
  acceptTerms: z.literal(true),
  marketingOptIn: z.boolean(),
});
export type ProfileInput = z.infer<typeof ProfileInput>;
