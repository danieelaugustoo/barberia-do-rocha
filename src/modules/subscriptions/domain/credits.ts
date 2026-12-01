import { resolvePriceRule, type PriceRule } from "@/modules/pricing";
import { addDays } from "@/shared/time";

/**
 * O mês só fica bloqueado se TODOS os dias dele caem em regra sem plano (dezembro, decisão D4).
 * Uma regra que bloqueia só alguns dias apenas faz esses dias saírem avulsos em `quote`.
 */
export function canActivatePeriod(
  month: string,
  rules: PriceRule[],
): { ok: true } | { ok: false; code: "PLAN_NOT_ALLOWED_IN_PERIOD" } {
  const prefix = month.slice(0, 7);
  for (let day = `${prefix}-01`; day.startsWith(prefix); day = addDays(day, 1)) {
    if (resolvePriceRule(day, rules).planAllowed) return { ok: true };
  }
  return { ok: false, code: "PLAN_NOT_ALLOWED_IN_PERIOD" };
}
