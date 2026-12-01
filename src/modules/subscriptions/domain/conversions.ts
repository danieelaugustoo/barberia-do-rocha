import { creditsUsable, resolvePriceRule, type PriceRule } from "@/modules/pricing";
import { toLocalDate } from "@/shared/time";
import type { ApptForConversion, SubscriptionPeriod } from "./types";

const byStart = (a: ApptForConversion, b: ApptForConversion) =>
  a.startsAt.getTime() - b.startsAt.getTime();

const isFuture = (a: ApptForConversion, now: Date) => a.startsAt.getTime() > now.getTime();

/**
 * Avulsos futuros que passam a usar crédito quando o período passa a permitir (ativado, ou pago
 * depois do atraso; também o mês seguinte marcado antes da ativação). Em ordem de data, até os
 * créditos que restam. O mês é o LOCAL do atendimento.
 */
export function selectForCreditConversion(input: {
  appointments: ApptForConversion[];
  period: SubscriptionPeriod;
  rules: PriceRule[];
  now: Date;
  dueDay: number;
}): string[] {
  const { period } = input;
  const remaining = Math.max(0, period.creditsTotal - period.creditsUsed);
  return input.appointments
    .filter((a) => {
      if (a.status !== "CONFIRMED" || a.paymentKind !== "SINGLE" || !isFuture(a, input.now))
        return false;
      const localDate = toLocalDate(a.startsAt);
      return (
        localDate.slice(0, 7) === period.month.slice(0, 7) &&
        resolvePriceRule(localDate, input.rules).planAllowed &&
        creditsUsable(period, localDate, input.dueDay)
      );
    })
    .sort(byStart)
    .slice(0, remaining)
    .map((a) => a.id);
}

/**
 * No dia seguinte ao limite, créditos futuros de um período ainda sem pagamento voltam a avulso
 * (o job `plan-overdue` devolve os créditos).
 */
export function selectForOverdueConversion(input: {
  appointments: ApptForConversion[];
  period: SubscriptionPeriod;
  now: Date;
  dueDay: number;
}): string[] {
  const { period } = input;
  if (period.status !== "AWAITING_PAYMENT") return [];
  const dueDate = `${period.month.slice(0, 7)}-${String(input.dueDay).padStart(2, "0")}`;
  if (toLocalDate(input.now) <= dueDate) return [];
  return input.appointments
    .filter(
      (a) =>
        a.status === "CONFIRMED" &&
        a.paymentKind === "PLAN_CREDIT" &&
        a.subscriptionPeriodId === period.id &&
        isFuture(a, input.now),
    )
    .sort(byStart)
    .map((a) => a.id);
}
