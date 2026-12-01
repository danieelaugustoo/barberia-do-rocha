import type { PlanPeriod } from "./types";

/**
 * Os créditos do período valem na data local dada? PAID: o mês inteiro. AWAITING_PAYMENT: até o
 * dia limite do pagamento, inclusive (01, 1.3). CANCELLED ou ausente: nunca.
 */
export function creditsUsable(
  period: PlanPeriod | null,
  localDate: string,
  dueDay: number,
): boolean {
  if (period === null) return false;
  if (period.status === "PAID") return true;
  if (period.status === "AWAITING_PAYMENT") return Number(localDate.slice(8, 10)) <= dueDay;
  return false;
}
