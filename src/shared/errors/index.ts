/** Códigos de erro de negócio e de borda (04, 4.3) mais os de domínio puro. */
export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "CSRF_REJECTED"
  | "ACCOUNT_BLOCKED"
  | "PROFILE_INCOMPLETE"
  | "STEP_UP_REQUIRED"
  | "NOT_FOUND"
  | "SLOT_TAKEN"
  | "IDEMPOTENCY_KEY_REUSED"
  | "SLOT_UNAVAILABLE"
  | "OUTSIDE_BOOKING_WINDOW"
  | "MAX_BOOKINGS_PER_WEEK"
  | "MAX_BOOKINGS_PER_DAY"
  | "DAY_CLOSED"
  | "OVER_LIMIT_CONFIRMATION_REQUIRED"
  | "SCHEDULE_CONFLICT"
  | "CANCEL_DEADLINE_PASSED"
  | "PLAN_NOT_ALLOWED_IN_PERIOD"
  | "RATE_LIMITED"
  | "INTERNAL"
  | "PRICE_RULE_MISSING"
  | "INVALID_TRANSITION";

export class DomainError extends Error {
  constructor(
    public code: ErrorCode,
    public meta?: Record<string, unknown>,
  ) {
    super(code);
    this.name = "DomainError";
  }
}
