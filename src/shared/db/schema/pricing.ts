import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  integer,
  pgTable,
  smallint,
  time,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { createdAt, pk, tstz } from "./columns";
import { services } from "./scheduling";

export const priceRules = pgTable(
  "price_rules",
  {
    id: pk(),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id),
    label: varchar("label", { length: 60 }).notNull(),
    priceCents: integer("price_cents").notNull(),
    planAllowed: boolean("plan_allowed").notNull(),
    priority: smallint("priority").notNull().default(0),
    startsOn: date("starts_on", { mode: "string" }),
    endsOn: date("ends_on", { mode: "string" }),
    recurringMonth: smallint("recurring_month"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    check("price_rules_price_nonneg", sql`${t.priceCents} >= 0`),
    check("price_rules_range_both_or_none", sql`(${t.startsOn} IS NULL) = (${t.endsOn} IS NULL)`),
    check("price_rules_range_order", sql`${t.startsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`),
    check(
      "price_rules_month_range",
      sql`${t.recurringMonth} IS NULL OR ${t.recurringMonth} BETWEEN 1 AND 12`,
    ),
    check(
      "price_rules_range_xor_month",
      sql`NOT (${t.startsOn} IS NOT NULL AND ${t.recurringMonth} IS NOT NULL)`,
    ),
    // Só uma regra padrão (sem datas e sem mês) ativa por serviço.
    uniqueIndex("price_rules_one_default_per_service")
      .on(t.serviceId)
      .where(sql`${t.active} AND ${t.startsOn} IS NULL AND ${t.recurringMonth} IS NULL`),
  ],
);

export const settings = pgTable(
  "settings",
  {
    id: smallint("id").primaryKey().default(1),
    planPriceCents: integer("plan_price_cents").notNull().default(8500),
    planCredits: smallint("plan_credits").notNull().default(4),
    planPaymentDueDay: smallint("plan_payment_due_day").notNull().default(10),
    serviceDurationMinutes: smallint("service_duration_minutes").notNull().default(50),
    slotStepMinutes: smallint("slot_step_minutes").notNull().default(50),
    minLeadMinutes: integer("min_lead_minutes").notNull().default(120),
    maxAdvanceDays: smallint("max_advance_days").notNull().default(30),
    cancelHoursBefore: smallint("cancel_hours_before").notNull().default(5),
    cancelEarliestTime: time("cancel_earliest_time").notNull().default("08:00"),
    cancelPreviousDayTime: time("cancel_previous_day_time").notNull().default("22:00"),
    maxBookingsPerWeek: smallint("max_bookings_per_week").notNull().default(2),
    maxBookingsPerDayPerClient: smallint("max_bookings_per_day_per_client").notNull().default(1),
    closedWeekdays: smallint("closed_weekdays")
      .array()
      .notNull()
      .default(sql`'{0}'::smallint[]`),
    noshowAlertThreshold: smallint("noshow_alert_threshold").notNull().default(2),
    noshowAlertWindowDays: smallint("noshow_alert_window_days").notNull().default(90),
    completionCorrectionDays: smallint("completion_correction_days").notNull().default(7),
    retentionMonths: smallint("retention_months").notNull().default(12),
    reminderHoursBefore: smallint("reminder_hours_before").notNull().default(24),
    dailySummaryTime: time("daily_summary_time").notNull().default("07:00"),
    otpDailyCap: smallint("otp_daily_cap").notNull().default(40),
    businessName: varchar("business_name", { length: 80 }).notNull().default("Barbearia do Rocha"),
    businessAddress: varchar("business_address", { length: 200 }).notNull().default(""),
    businessWhatsappE164: varchar("business_whatsapp_e164", { length: 16 }),
    updatedAt: tstz("updated_at").notNull().defaultNow(),
    updatedBy: uuid("updated_by").references(() => user.id),
  },
  (t) => [
    check("settings_single_row", sql`${t.id} = 1`),
    check("settings_plan_price", sql`${t.planPriceCents} >= 0`),
    check("settings_plan_credits", sql`${t.planCredits} BETWEEN 1 AND 31`),
    check("settings_due_day", sql`${t.planPaymentDueDay} BETWEEN 1 AND 28`),
    check("settings_duration", sql`${t.serviceDurationMinutes} BETWEEN 10 AND 240`),
    check("settings_step", sql`${t.slotStepMinutes} BETWEEN 5 AND 240`),
    check("settings_min_lead", sql`${t.minLeadMinutes} BETWEEN 0 AND 1440`),
    check("settings_max_advance", sql`${t.maxAdvanceDays} BETWEEN 1 AND 365`),
    check("settings_cancel_hours", sql`${t.cancelHoursBefore} BETWEEN 0 AND 72`),
    check("settings_per_week", sql`${t.maxBookingsPerWeek} BETWEEN 1 AND 14`),
    check("settings_per_day", sql`${t.maxBookingsPerDayPerClient} BETWEEN 1 AND 5`),
    check("settings_closed_weekdays", sql`${t.closedWeekdays} <@ ARRAY[0,1,2,3,4,5,6]::smallint[]`),
    check("settings_noshow_threshold", sql`${t.noshowAlertThreshold} BETWEEN 1 AND 20`),
    check("settings_noshow_window", sql`${t.noshowAlertWindowDays} BETWEEN 7 AND 365`),
    check("settings_correction_days", sql`${t.completionCorrectionDays} BETWEEN 0 AND 60`),
    check("settings_retention", sql`${t.retentionMonths} BETWEEN 1 AND 120`),
    check("settings_reminder_hours", sql`${t.reminderHoursBefore} BETWEEN 1 AND 72`),
    check("settings_otp_cap", sql`${t.otpDailyCap} BETWEEN 1 AND 100`),
    check(
      "settings_whatsapp_format",
      sql`${t.businessWhatsappE164} IS NULL OR ${t.businessWhatsappE164} ~ '^\\+[1-9][0-9]{7,14}$'`,
    ),
  ],
);
