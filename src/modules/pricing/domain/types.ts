export type PriceRule = {
  id: string;
  priceCents: number;
  planAllowed: boolean;
  priority: number;
  startsOn: string | null;
  endsOn: string | null;
  recurringMonth: number | null;
  active: boolean;
  createdAt: Date;
};

export type PlanPeriodStatus = "AWAITING_PAYMENT" | "PAID" | "CANCELLED";

export type PlanPeriod = {
  id: string;
  /** Sempre o dia 1: YYYY-MM-01. */
  month: string;
  status: PlanPeriodStatus;
  creditsTotal: number;
  creditsUsed: number;
};

export type SingleReason =
  "NO_PLAN" | "PLAN_NOT_ALLOWED_IN_PERIOD" | "PLAN_OVERDUE" | "NO_CREDITS_LEFT";

export type Quote =
  | { kind: "PLAN_CREDIT"; priceCents: 0; priceRuleId: string; subscriptionPeriodId: string }
  | { kind: "SINGLE"; priceCents: number; priceRuleId: string; reason: SingleReason };
