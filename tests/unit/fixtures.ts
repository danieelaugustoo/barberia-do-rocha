import type { PlanPeriod, PriceRule } from "@/modules/pricing";

export const rule = (overrides: Partial<PriceRule> = {}): PriceRule => ({
  id: "r-default",
  priceCents: 2500,
  planAllowed: true,
  priority: 0,
  startsOn: null,
  endsOn: null,
  recurringMonth: null,
  active: true,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  ...overrides,
});

export const DEFAULT_RULES: PriceRule[] = [
  rule(),
  rule({ id: "r-dez", priceCents: 3500, planAllowed: false, priority: 10, recurringMonth: 12 }),
];

export const period = (overrides: Partial<PlanPeriod> = {}): PlanPeriod => ({
  id: "p1",
  month: "2027-01-01",
  status: "PAID",
  creditsTotal: 4,
  creditsUsed: 0,
  ...overrides,
});

/** Valores padrão de `settings` (03, 3.3). */
export const SETTINGS = {
  serviceDurationMinutes: 50,
  slotStepMinutes: 50,
  minLeadMinutes: 120,
  maxAdvanceDays: 30,
  cancelHoursBefore: 5,
  cancelEarliestTime: "08:00",
  cancelPreviousDayTime: "22:00",
  maxBookingsPerWeek: 2,
  maxBookingsPerDayPerClient: 1,
  planPriceCents: 8500,
  planCredits: 4,
  planPaymentDueDay: 10,
  closedWeekdays: [0],
  noshowAlertThreshold: 2,
  noshowAlertWindowDays: 90,
  completionCorrectionDays: 7,
  retentionMonths: 12,
};
