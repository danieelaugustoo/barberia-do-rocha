import { DomainError } from "@/shared/errors";
import type { AppointmentStatus, PaymentKind } from "./types";

export type PaymentStatus = "NOT_APPLICABLE" | "PENDING" | "PAID";

export type ApptState = {
  status: AppointmentStatus;
  paymentKind: PaymentKind;
  paymentStatus: PaymentStatus;
  startsAt: Date;
  endsAt: Date;
};

type Outcome = { status: "COMPLETED"; paymentStatus: PaymentStatus };

const invalid = (a: ApptState): never => {
  throw new DomainError("INVALID_TRANSITION", { status: a.status });
};

// Plano não tem cobrança por atendimento; avulso fica pago ou pendente (01, 1.8).
const paymentFor = (a: ApptState, paid: boolean): PaymentStatus =>
  a.paymentKind === "PLAN_CREDIT" ? "NOT_APPLICABLE" : paid ? "PAID" : "PENDING";

/** Concluir e marcar falta só valem a partir do início (01, 1.7): um toque errado num horário futuro
 * consumiria crédito, contaria para o alerta de faltas e manteria o horário ocupado. */
const started = (a: ApptState, now: Date) => now.getTime() >= a.startsAt.getTime();

export function complete(a: ApptState, paid: boolean, now: Date): Outcome {
  if (a.status !== "CONFIRMED" || !started(a, now)) return invalid(a);
  return { status: "COMPLETED", paymentStatus: paymentFor(a, paid) };
}

export function markNoShow(
  a: ApptState,
  now: Date,
): { status: "NO_SHOW"; paymentStatus: "NOT_APPLICABLE" } {
  if (a.status !== "CONFIRMED" || !started(a, now)) return invalid(a);
  return { status: "NO_SHOW", paymentStatus: "NOT_APPLICABLE" };
}

/** Job das 23h59: confirmado que já terminou vira concluído e (avulso) pago. */
export function closeDay(a: ApptState, now: Date): Outcome | null {
  if (a.status !== "CONFIRMED" || a.endsAt.getTime() > now.getTime()) return null;
  return complete(a, true, now);
}

/** Admin/barbeiro cancela qualquer atendimento confirmado, mas só ANTES do início (01, 1.7). */
export function canAdminCancel(
  a: Pick<ApptState, "status" | "startsAt">,
  now: Date,
): { ok: true } | { ok: false; code: "INVALID_TRANSITION" } {
  if (a.status !== "CONFIRMED" || now.getTime() >= a.startsAt.getTime()) {
    return { ok: false, code: "INVALID_TRANSITION" };
  }
  return { ok: true };
}

const DAY = 86_400_000;

/** Corrige concluído ⇄ falta e pago ⇄ pendente até `correctionDays` depois do FIM do atendimento. */
export function correct(
  a: ApptState,
  target: { status: "NO_SHOW" } | { status: "COMPLETED"; paid: boolean },
  now: Date,
  correctionDays: number,
): { status: "COMPLETED" | "NO_SHOW"; paymentStatus: PaymentStatus } {
  const decided = a.status === "COMPLETED" || a.status === "NO_SHOW";
  if (!decided || now.getTime() - a.endsAt.getTime() > correctionDays * DAY) return invalid(a);
  if (target.status === "NO_SHOW") return { status: "NO_SHOW", paymentStatus: "NOT_APPLICABLE" };
  return { status: "COMPLETED", paymentStatus: paymentFor(a, target.paid) };
}

/** "Recebido": só avulso concluído e ainda pendente. */
export function markPaid(a: ApptState): { paymentStatus: "PAID" } {
  if (a.status !== "COMPLETED" || a.paymentKind !== "SINGLE" || a.paymentStatus !== "PENDING") {
    return invalid(a);
  }
  return { paymentStatus: "PAID" };
}

const consumesCredit = (s: AppointmentStatus) => s !== "CANCELLED";

/** Variação de `credits_used` numa mudança de status: só cancelar devolve; falta consome. */
export function creditDelta(
  from: AppointmentStatus,
  to: AppointmentStatus,
  paymentKind: PaymentKind,
): -1 | 0 | 1 {
  if (paymentKind !== "PLAN_CREDIT") return 0;
  return (Number(consumesCredit(to)) - Number(consumesCredit(from))) as -1 | 0 | 1;
}
