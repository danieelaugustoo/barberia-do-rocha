import { DomainError } from "@/shared/errors";
import type { Clock } from "@/shared/time";
import { enrollmentStatus } from "../domain/enrollment";
import { slideSession } from "../domain/session-policy";
import type { AuthedSession, SessionOpts } from "../domain/session-types";
import type { SessionRepo } from "../infra/session-repo";

/** O pedaço do Better Auth que usamos: lê a sessão pelo cookie dos headers. */
export type SessionSource = {
  api: {
    getSession(args: {
      headers: Headers;
    }): Promise<{ session: { id: string }; user: { id: string } } | null>;
  };
};

export type SessionDeps = { auth: SessionSource; repo: SessionRepo; clock: Clock };

const FRESH_MS = 600_000;

/**
 * Identifica e autoriza a sessão de CADA requisição (05, 5.3 e 5.4). Nada é confiado de chamadas
 * anteriores: o status do usuário é relido do banco, o vencimento é recalculado pela política do
 * papel e a inscrição do funcionário é conferida. Lança DomainError.
 */
export async function requireSession(
  headers: Headers,
  opts: SessionOpts,
  deps: SessionDeps,
): Promise<AuthedSession> {
  const { repo, clock } = deps;
  const found = await deps.auth.api.getSession({ headers });
  if (!found) throw new DomainError("UNAUTHENTICATED");

  const [user, row] = await Promise.all([
    repo.loadUser(found.user.id),
    repo.loadSession(found.session.id),
  ]);
  if (!user || !row) throw new DomainError("UNAUTHENTICATED");
  if (user.status !== "ACTIVE") throw new DomainError("ACCOUNT_BLOCKED");

  const now = clock.now();
  const slid = slideSession({
    role: user.role,
    now,
    expiresAt: row.expiresAt,
    maxExpiresAt: row.maxExpiresAt,
  });
  if (slid.status === "EXPIRED") {
    await repo.revokeSession(row.id);
    throw new DomainError("UNAUTHENTICATED");
  }
  if (slid.changed) await repo.updateExpiry(row.id, slid.expiresAt);

  if (opts.roles && !opts.roles.includes(user.role)) throw new DomainError("FORBIDDEN");

  const { enrolled } = enrollmentStatus(user);
  if (!enrolled && !opts.allowUnenrolledStaff) throw new DomainError("ENROLLMENT_REQUIRED");

  const profileComplete = user.role !== "CLIENT" || user.profileCompletedAt !== null;
  if (!profileComplete && !opts.allowIncompleteProfile) throw new DomainError("PROFILE_INCOMPLETE");

  const fresh = now.getTime() - row.createdAt.getTime() < FRESH_MS;
  if (opts.fresh && !fresh) throw new DomainError("STEP_UP_REQUIRED");

  await repo.touchActivity(user.id, now);
  return {
    sessionId: row.id,
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    profileComplete,
    fresh,
    enrolled,
  };
}

/** Mesma lógica, sem lançar: para Server Components que só decidem o que mostrar. */
export async function getSessionOrNull(
  headers: Headers,
  deps: SessionDeps,
  opts: SessionOpts = { allowIncompleteProfile: true, allowUnenrolledStaff: true },
): Promise<AuthedSession | null> {
  try {
    return await requireSession(headers, opts, deps);
  } catch (error) {
    if (error instanceof DomainError) return null;
    throw error;
  }
}
