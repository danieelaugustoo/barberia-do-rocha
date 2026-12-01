import { DomainError } from "@/shared/errors";
import { toLocalDate } from "@/shared/time";
import { creditsUsable } from "./plan";
import type { PlanPeriod, PriceRule, Quote, SingleReason } from "./types";

function covers(rule: PriceRule, localDate: string): boolean {
  if (rule.recurringMonth !== null) return Number(localDate.slice(5, 7)) === rule.recurringMonth;
  if (rule.startsOn !== null && rule.endsOn !== null) {
    return rule.startsOn <= localDate && localDate <= rule.endsOn;
  }
  // Regra padrão: sem datas e sem mês. Com só uma das datas, é dado inconsistente e não cobre nada.
  return rule.startsOn === null && rule.endsOn === null;
}

/** Maior prioridade; empate: createdAt mais recente; empate total: id maior (determinístico). */
export function resolvePriceRule(localDate: string, rules: PriceRule[]): PriceRule {
  const best = rules
    .filter((r) => r.active && covers(r, localDate))
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        b.createdAt.getTime() - a.createdAt.getTime() ||
        b.id.localeCompare(a.id),
    )[0];
  if (!best) throw new DomainError("PRICE_RULE_MISSING", { localDate });
  return best;
}

export function quote(input: {
  startsAt: Date;
  rules: PriceRule[];
  period: PlanPeriod | null;
  planPaymentDueDay: number;
}): Quote {
  const localDate = toLocalDate(input.startsAt);
  const rule = resolvePriceRule(localDate, input.rules);
  // O período precisa ser do mês LOCAL do atendimento (31/12 23h locais já é 01/01 em UTC).
  const period =
    input.period && input.period.month.slice(0, 7) === localDate.slice(0, 7) ? input.period : null;

  const single = (reason: SingleReason): Quote => ({
    kind: "SINGLE",
    priceCents: rule.priceCents,
    priceRuleId: rule.id,
    reason,
  });

  // Em mês sem plano (dezembro) ninguém tem período (canActivatePeriod impede): o motivo honesto é
  // "o plano não vale", não "ainda sem plano".
  if (!rule.planAllowed) return single("PLAN_NOT_ALLOWED_IN_PERIOD");
  if (period === null || period.status === "CANCELLED") return single("NO_PLAN");
  if (!creditsUsable(period, localDate, input.planPaymentDueDay)) return single("PLAN_OVERDUE");
  if (period.creditsUsed >= period.creditsTotal) return single("NO_CREDITS_LEFT");
  return {
    kind: "PLAN_CREDIT",
    priceCents: 0,
    priceRuleId: rule.id,
    subscriptionPeriodId: period.id,
  };
}
