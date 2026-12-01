import { sql } from "drizzle-orm";
import { check, date, integer, pgTable, smallint, unique, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { createdAt, pk, tstz } from "./columns";
import { subscriptionStatus } from "./enums";

export const subscriptionPeriods = pgTable(
  "subscription_periods",
  {
    id: pk(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    month: date("month", { mode: "string" }).notNull(),
    status: subscriptionStatus("status").notNull(),
    priceCents: integer("price_cents").notNull(),
    creditsTotal: smallint("credits_total").notNull(),
    creditsUsed: smallint("credits_used").notNull().default(0),
    paidAt: tstz("paid_at"),
    markedPaidBy: uuid("marked_paid_by").references(() => user.id),
    activatedBy: uuid("activated_by").references(() => user.id),
    activatedAt: tstz("activated_at"),
    cancelledAt: tstz("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("subscription_periods_user_month").on(t.userId, t.month),
    check("subscription_periods_first_day", sql`extract(day FROM ${t.month}) = 1`),
    check("subscription_periods_price_nonneg", sql`${t.priceCents} >= 0`),
    check("subscription_periods_credits_total", sql`${t.creditsTotal} >= 0`),
    check(
      "subscription_periods_credits_used",
      sql`${t.creditsUsed} BETWEEN 0 AND ${t.creditsTotal}`,
    ),
  ],
);
