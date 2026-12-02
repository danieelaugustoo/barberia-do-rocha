import type { Role } from "./session-types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// 05, 5.3 e 5.4: cliente 30 dias renovados com o uso; funcionário 30 min de inatividade e teto de 8 h.
const CLIENT_IDLE = 30 * DAY;
const STAFF_IDLE = 30 * MINUTE;
const STAFF_ABSOLUTE = 8 * HOUR;
// Só regrava o vencimento quando o ganho vale a escrita (evita um UPDATE por requisição).
const CLIENT_MIN_GAIN = DAY;
const STAFF_MIN_GAIN = MINUTE;

const idleOf = (role: Role) => (role === "CLIENT" ? CLIENT_IDLE : STAFF_IDLE);
const add = (d: Date, ms: number) => new Date(d.getTime() + ms);

/** Vencimentos de uma sessão nova. Cliente não tem teto absoluto (a sessão se renova com o uso). */
export function sessionTimes(
  role: Role,
  now: Date,
): { expiresAt: Date; maxExpiresAt: Date | null } {
  return {
    expiresAt: add(now, idleOf(role)),
    maxExpiresAt: role === "CLIENT" ? null : add(now, STAFF_ABSOLUTE),
  };
}

/** Aplicada a cada requisição autenticada: expira, ou estende sem passar do teto absoluto. */
export function slideSession(input: {
  role: Role;
  now: Date;
  expiresAt: Date;
  maxExpiresAt: Date | null;
}): { status: "EXPIRED" } | { status: "OK"; expiresAt: Date; changed: boolean } {
  const { role, now, expiresAt, maxExpiresAt } = input;
  if (now >= expiresAt || (maxExpiresAt !== null && now >= maxExpiresAt))
    return { status: "EXPIRED" };

  const wanted = add(now, idleOf(role));
  const next = maxExpiresAt !== null && wanted > maxExpiresAt ? maxExpiresAt : wanted;
  const minGain = role === "CLIENT" ? CLIENT_MIN_GAIN : STAFF_MIN_GAIN;
  if (next.getTime() - expiresAt.getTime() < minGain)
    return { status: "OK", expiresAt, changed: false };
  return { status: "OK", expiresAt: next, changed: true };
}
