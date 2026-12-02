import "server-only";
import { headers } from "next/headers";
import { cache } from "react";

/**
 * Sessão para Server Components (layout e páginas). Uma consulta por requisição, compartilhada
 * entre layout e página. É experiência (redirecionar), não segurança: os dados passam pela
 * camada de acesso com as próprias checagens. Container por import dinâmico (ver route.ts).
 */
export const getPageSession = cache(async () => {
  const { getContainer } = await import("./container");
  const { getSessionOrNull } = await import("@/modules/auth");
  return getSessionOrNull(await headers(), getContainer().sessionDeps);
});

/** Pendências da inscrição do funcionário (senha, app autenticador, passkey), para a tela de segurança. */
export const getEnrollmentMissing = cache(async () => {
  const session = await getPageSession();
  if (!session || session.role === "CLIENT") return null;
  const { getContainer } = await import("./container");
  const { enrollmentStatus } = await import("@/modules/auth");
  const user = await getContainer().sessionDeps.repo.loadUser(session.userId);
  if (!user) return null;
  return enrollmentStatus({
    role: session.role,
    twoFactorEnabled: user.twoFactorEnabled,
    passkeyCount: user.passkeyCount,
    mustChangePassword: user.mustChangePassword,
  }).missing;
});
