import { pgEnum } from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["CLIENT", "BARBER", "ADMIN"]);
export const userStatus = pgEnum("user_status", ["ACTIVE", "BLOCKED", "ANONYMIZED"]);
export const appointmentStatus = pgEnum("appointment_status", [
  "CONFIRMED",
  "CANCELLED",
  "COMPLETED",
  "NO_SHOW",
]);
export const paymentKind = pgEnum("payment_kind", ["SINGLE", "PLAN_CREDIT"]);
export const actorKind = pgEnum("actor_kind", ["CLIENT", "ADMIN", "BARBER", "SYSTEM"]);
export const subscriptionStatus = pgEnum("subscription_status", [
  "AWAITING_PAYMENT",
  "PAID",
  "CANCELLED",
]);
export const paymentStatus = pgEnum("payment_status", ["NOT_APPLICABLE", "PENDING", "PAID"]);
export const calendarOverrideKind = pgEnum("calendar_override_kind", ["CLOSE_DAY", "OPEN_HOLIDAY"]);
export const outboxStatus = pgEnum("outbox_status", ["PENDING", "SENT", "FAILED", "DEAD"]);
