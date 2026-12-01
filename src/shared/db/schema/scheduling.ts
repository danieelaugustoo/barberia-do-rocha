import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  time,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { createdAt, pk, tstz, tstzrange, updatedAt } from "./columns";
import {
  actorKind,
  appointmentStatus,
  calendarOverrideKind,
  paymentKind,
  paymentStatus,
} from "./enums";
import { priceRules } from "./pricing";
import { subscriptionPeriods } from "./subscriptions";

export const barbers = pgTable("barbers", {
  id: pk(),
  userId: uuid("user_id").references(() => user.id),
  displayName: varchar("display_name", { length: 60 }).notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const services = pgTable(
  "services",
  {
    id: pk(),
    name: varchar("name", { length: 80 }).notNull(),
    durationMinutes: smallint("duration_minutes").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [check("services_duration", sql`${t.durationMinutes} BETWEEN 10 AND 240`)],
);

export const scheduleBlocks = pgTable(
  "schedule_blocks",
  {
    id: pk(),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barbers.id),
    date: date("date", { mode: "string" }).notNull(),
    startTime: time("start_time").notNull(),
    endTime: time("end_time").notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("schedule_blocks_order", sql`${t.endTime} > ${t.startTime}`),
    index("schedule_blocks_barber_date_idx").on(t.barberId, t.date),
  ],
);

export const timeOff = pgTable(
  "time_off",
  {
    id: pk(),
    barberId: uuid("barber_id").references(() => barbers.id),
    period: tstzrange("period").notNull(),
    reason: varchar("reason", { length: 120 }),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [index("time_off_period_gist").using("gist", t.period)],
);

export const calendarOverrides = pgTable(
  "calendar_overrides",
  {
    id: pk(),
    date: date("date", { mode: "string" }).notNull(),
    kind: calendarOverrideKind("kind").notNull(),
    reason: varchar("reason", { length: 120 }).notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("calendar_overrides_date_unique").on(t.date)],
);

export const appointments = pgTable(
  "appointments",
  {
    id: pk(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => user.id),
    barberId: uuid("barber_id")
      .notNull()
      .references(() => barbers.id),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    status: appointmentStatus("status").notNull().default("CONFIRMED"),
    paymentKind: paymentKind("payment_kind").notNull(),
    priceCents: integer("price_cents").notNull(),
    priceRuleId: uuid("price_rule_id")
      .notNull()
      .references(() => priceRules.id),
    subscriptionPeriodId: uuid("subscription_period_id").references(() => subscriptionPeriods.id),
    createdByKind: actorKind("created_by_kind").notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    paymentStatus: paymentStatus("payment_status").notNull().default("NOT_APPLICABLE"),
    paidAt: tstz("paid_at"),
    paidMarkedBy: uuid("paid_marked_by").references(() => user.id),
    adminNote: varchar("admin_note", { length: 500 }),
    cancelledAt: tstz("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => user.id),
    cancelReason: varchar("cancel_reason", { length: 200 }),
    statusChangedAt: tstz("status_changed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("appointments_time_order", sql`${t.endsAt} > ${t.startsAt}`),
    check("appointments_price_nonneg", sql`${t.priceCents} >= 0`),
    check(
      "appointments_plan_has_period",
      sql`(${t.paymentKind} = 'PLAN_CREDIT') = (${t.subscriptionPeriodId} IS NOT NULL)`,
    ),
    check(
      "appointments_plan_is_free",
      sql`${t.paymentKind} <> 'PLAN_CREDIT' OR ${t.priceCents} = 0`,
    ),
    check(
      "appointments_cancelled_coherent",
      sql`(${t.status} = 'CANCELLED') = (${t.cancelledAt} IS NOT NULL)`,
    ),
    check(
      "appointments_payment_only_single_completed",
      sql`${t.paymentStatus} = 'NOT_APPLICABLE' OR (${t.paymentKind} = 'SINGLE' AND ${t.status} = 'COMPLETED')`,
    ),
    index("appointments_barber_starts_idx").on(t.barberId, t.startsAt),
    index("appointments_client_starts_idx").on(t.clientId, sql`${t.startsAt} DESC`),
    index("appointments_confirmed_starts_idx")
      .on(t.startsAt)
      .where(sql`${t.status} = 'CONFIRMED'`),
    index("appointments_pending_payment_idx")
      .on(t.clientId)
      .where(sql`${t.paymentStatus} = 'PENDING'`),
  ],
);
