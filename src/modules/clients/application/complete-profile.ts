import { DomainError } from "@/shared/errors";
import { normalizeBrPhone } from "../domain/phone";
import { TERMS_VERSION } from "../domain/profile";

export interface ClientRepo {
  /** Grava o perfil do usuário ATIVO. Devolve false se não existe usuário ativo com esse id. */
  saveProfile(
    input: {
      userId: string;
      name: string;
      phoneE164: string;
      marketingOptIn: boolean;
      termsVersion: string;
    },
    now: Date,
  ): Promise<boolean>;
}

/**
 * Completa o cadastro do próprio cliente. `userId` vem da sessão (nunca do corpo). Valida o telefone
 * de novo mesmo com o schema já tendo validado: o caso de uso não confia em quem o chama.
 */
export async function completeProfile(
  deps: { repo: ClientRepo },
  input: { userId: string; name: string; phone: string; marketingOptIn: boolean },
  now: Date,
): Promise<{ profileComplete: true }> {
  const phoneE164 = normalizeBrPhone(input.phone);
  if (phoneE164 === null) throw new DomainError("VALIDATION_FAILED", { field: "phone" });
  const saved = await deps.repo.saveProfile(
    {
      userId: input.userId,
      name: input.name,
      phoneE164,
      marketingOptIn: input.marketingOptIn,
      termsVersion: TERMS_VERSION,
    },
    now,
  );
  if (!saved) throw new DomainError("ACCOUNT_BLOCKED");
  return { profileComplete: true };
}
