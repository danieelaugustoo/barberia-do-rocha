CREATE TYPE "public"."actor_kind" AS ENUM('CLIENT', 'ADMIN', 'BARBER', 'SYSTEM');--> statement-breakpoint
CREATE TYPE "public"."appointment_status" AS ENUM('CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW');--> statement-breakpoint
CREATE TYPE "public"."calendar_override_kind" AS ENUM('CLOSE_DAY', 'OPEN_HOLIDAY');--> statement-breakpoint
CREATE TYPE "public"."outbox_status" AS ENUM('PENDING', 'SENT', 'FAILED', 'DEAD');--> statement-breakpoint
CREATE TYPE "public"."payment_kind" AS ENUM('SINGLE', 'PLAN_CREDIT');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('NOT_APPLICABLE', 'PENDING', 'PAID');--> statement-breakpoint
CREATE TYPE "public"."subscription_status" AS ENUM('AWAITING_PAYMENT', 'PAID', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('CLIENT', 'BARBER', 'ADMIN');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('ACTIVE', 'BLOCKED', 'ANONYMIZED');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "passkey" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"name" text,
	"public_key" text NOT NULL,
	"user_id" uuid NOT NULL,
	"credential_id" text NOT NULL,
	"counter" integer NOT NULL,
	"device_type" text NOT NULL,
	"backed_up" boolean NOT NULL,
	"transports" text,
	"created_at" timestamp with time zone,
	"aaguid" text
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" uuid NOT NULL,
	"impersonated_by" text,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "two_factor" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"user_id" uuid NOT NULL,
	"verified" boolean DEFAULT true,
	"failed_verification_count" integer DEFAULT 0,
	"locked_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"two_factor_enabled" boolean DEFAULT false,
	"role" "user_role" DEFAULT 'CLIENT' NOT NULL,
	"banned" boolean DEFAULT false,
	"ban_reason" text,
	"ban_expires" timestamp with time zone,
	"status" "user_status" DEFAULT 'ACTIVE' NOT NULL,
	"phone_e164" varchar(16),
	"profile_completed_at" timestamp with time zone,
	"terms_accepted_at" timestamp with time zone,
	"terms_version" varchar(20),
	"marketing_opt_in" boolean DEFAULT false NOT NULL,
	"last_activity_at" timestamp with time zone,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_email_normalized" CHECK ("user"."email" = lower(btrim("user"."email"))),
	CONSTRAINT "user_phone_e164_format" CHECK ("user"."phone_e164" IS NULL OR "user"."phone_e164" ~ '^\+[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid() NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "price_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"service_id" uuid NOT NULL,
	"label" varchar(60) NOT NULL,
	"price_cents" integer NOT NULL,
	"plan_allowed" boolean NOT NULL,
	"priority" smallint DEFAULT 0 NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"recurring_month" smallint,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "price_rules_price_nonneg" CHECK ("price_rules"."price_cents" >= 0),
	CONSTRAINT "price_rules_range_both_or_none" CHECK (("price_rules"."starts_on" IS NULL) = ("price_rules"."ends_on" IS NULL)),
	CONSTRAINT "price_rules_range_order" CHECK ("price_rules"."starts_on" IS NULL OR "price_rules"."ends_on" >= "price_rules"."starts_on"),
	CONSTRAINT "price_rules_month_range" CHECK ("price_rules"."recurring_month" IS NULL OR "price_rules"."recurring_month" BETWEEN 1 AND 12),
	CONSTRAINT "price_rules_range_xor_month" CHECK (NOT ("price_rules"."starts_on" IS NOT NULL AND "price_rules"."recurring_month" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"plan_price_cents" integer DEFAULT 8500 NOT NULL,
	"plan_credits" smallint DEFAULT 4 NOT NULL,
	"plan_payment_due_day" smallint DEFAULT 10 NOT NULL,
	"service_duration_minutes" smallint DEFAULT 50 NOT NULL,
	"slot_step_minutes" smallint DEFAULT 50 NOT NULL,
	"min_lead_minutes" integer DEFAULT 120 NOT NULL,
	"max_advance_days" smallint DEFAULT 30 NOT NULL,
	"cancel_hours_before" smallint DEFAULT 5 NOT NULL,
	"cancel_earliest_time" time DEFAULT '08:00' NOT NULL,
	"cancel_previous_day_time" time DEFAULT '22:00' NOT NULL,
	"max_bookings_per_week" smallint DEFAULT 2 NOT NULL,
	"max_bookings_per_day_per_client" smallint DEFAULT 1 NOT NULL,
	"closed_weekdays" smallint[] DEFAULT '{0}'::smallint[] NOT NULL,
	"noshow_alert_threshold" smallint DEFAULT 2 NOT NULL,
	"noshow_alert_window_days" smallint DEFAULT 90 NOT NULL,
	"completion_correction_days" smallint DEFAULT 7 NOT NULL,
	"retention_months" smallint DEFAULT 12 NOT NULL,
	"reminder_hours_before" smallint DEFAULT 24 NOT NULL,
	"daily_summary_time" time DEFAULT '07:00' NOT NULL,
	"otp_daily_cap" smallint DEFAULT 40 NOT NULL,
	"business_name" varchar(80) DEFAULT 'Barbearia do Rocha' NOT NULL,
	"business_address" varchar(200) DEFAULT '' NOT NULL,
	"business_whatsapp_e164" varchar(16),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "settings_single_row" CHECK ("settings"."id" = 1),
	CONSTRAINT "settings_plan_price" CHECK ("settings"."plan_price_cents" >= 0),
	CONSTRAINT "settings_plan_credits" CHECK ("settings"."plan_credits" BETWEEN 1 AND 31),
	CONSTRAINT "settings_due_day" CHECK ("settings"."plan_payment_due_day" BETWEEN 1 AND 28),
	CONSTRAINT "settings_duration" CHECK ("settings"."service_duration_minutes" BETWEEN 10 AND 240),
	CONSTRAINT "settings_step" CHECK ("settings"."slot_step_minutes" BETWEEN 5 AND 240),
	CONSTRAINT "settings_min_lead" CHECK ("settings"."min_lead_minutes" BETWEEN 0 AND 1440),
	CONSTRAINT "settings_max_advance" CHECK ("settings"."max_advance_days" BETWEEN 1 AND 365),
	CONSTRAINT "settings_cancel_hours" CHECK ("settings"."cancel_hours_before" BETWEEN 0 AND 72),
	CONSTRAINT "settings_per_week" CHECK ("settings"."max_bookings_per_week" BETWEEN 1 AND 14),
	CONSTRAINT "settings_per_day" CHECK ("settings"."max_bookings_per_day_per_client" BETWEEN 1 AND 5),
	CONSTRAINT "settings_closed_weekdays" CHECK ("settings"."closed_weekdays" <@ ARRAY[0,1,2,3,4,5,6]::smallint[]),
	CONSTRAINT "settings_noshow_threshold" CHECK ("settings"."noshow_alert_threshold" BETWEEN 1 AND 20),
	CONSTRAINT "settings_noshow_window" CHECK ("settings"."noshow_alert_window_days" BETWEEN 7 AND 365),
	CONSTRAINT "settings_correction_days" CHECK ("settings"."completion_correction_days" BETWEEN 0 AND 60),
	CONSTRAINT "settings_retention" CHECK ("settings"."retention_months" BETWEEN 1 AND 120),
	CONSTRAINT "settings_reminder_hours" CHECK ("settings"."reminder_hours_before" BETWEEN 1 AND 72),
	CONSTRAINT "settings_otp_cap" CHECK ("settings"."otp_daily_cap" BETWEEN 1 AND 100),
	CONSTRAINT "settings_whatsapp_format" CHECK ("settings"."business_whatsapp_e164" IS NULL OR "settings"."business_whatsapp_e164" ~ '^\+[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"barber_id" uuid NOT NULL,
	"service_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "appointment_status" DEFAULT 'CONFIRMED' NOT NULL,
	"payment_kind" "payment_kind" NOT NULL,
	"price_cents" integer NOT NULL,
	"price_rule_id" uuid NOT NULL,
	"subscription_period_id" uuid,
	"created_by_kind" "actor_kind" NOT NULL,
	"created_by" uuid,
	"payment_status" "payment_status" DEFAULT 'NOT_APPLICABLE' NOT NULL,
	"paid_at" timestamp with time zone,
	"paid_marked_by" uuid,
	"admin_note" varchar(500),
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" varchar(200),
	"status_changed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_time_order" CHECK ("appointments"."ends_at" > "appointments"."starts_at"),
	CONSTRAINT "appointments_price_nonneg" CHECK ("appointments"."price_cents" >= 0),
	CONSTRAINT "appointments_plan_has_period" CHECK (("appointments"."payment_kind" = 'PLAN_CREDIT') = ("appointments"."subscription_period_id" IS NOT NULL)),
	CONSTRAINT "appointments_plan_is_free" CHECK ("appointments"."payment_kind" <> 'PLAN_CREDIT' OR "appointments"."price_cents" = 0),
	CONSTRAINT "appointments_cancelled_coherent" CHECK (("appointments"."status" = 'CANCELLED') = ("appointments"."cancelled_at" IS NOT NULL)),
	CONSTRAINT "appointments_payment_only_single_completed" CHECK ("appointments"."payment_status" = 'NOT_APPLICABLE' OR ("appointments"."payment_kind" = 'SINGLE' AND "appointments"."status" = 'COMPLETED'))
);
--> statement-breakpoint
CREATE TABLE "barbers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"display_name" varchar(60) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendar_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"date" date NOT NULL,
	"kind" "calendar_override_kind" NOT NULL,
	"reason" varchar(120) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schedule_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"barber_id" uuid NOT NULL,
	"date" date NOT NULL,
	"start_time" time NOT NULL,
	"end_time" time NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_blocks_order" CHECK ("schedule_blocks"."end_time" > "schedule_blocks"."start_time")
);
--> statement-breakpoint
CREATE TABLE "services" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(80) NOT NULL,
	"duration_minutes" smallint NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "services_duration" CHECK ("services"."duration_minutes" BETWEEN 10 AND 240)
);
--> statement-breakpoint
CREATE TABLE "time_off" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"barber_id" uuid,
	"period" "tstzrange" NOT NULL,
	"reason" varchar(120),
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscription_periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"month" date NOT NULL,
	"status" "subscription_status" NOT NULL,
	"price_cents" integer NOT NULL,
	"credits_total" smallint NOT NULL,
	"credits_used" smallint DEFAULT 0 NOT NULL,
	"paid_at" timestamp with time zone,
	"marked_paid_by" uuid,
	"activated_by" uuid,
	"activated_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_periods_user_month" UNIQUE("user_id","month"),
	CONSTRAINT "subscription_periods_first_day" CHECK (extract(day FROM "subscription_periods"."month") = 1),
	CONSTRAINT "subscription_periods_price_nonneg" CHECK ("subscription_periods"."price_cents" >= 0),
	CONSTRAINT "subscription_periods_credits_total" CHECK ("subscription_periods"."credits_total" >= 0),
	CONSTRAINT "subscription_periods_credits_used" CHECK ("subscription_periods"."credits_used" BETWEEN 0 AND "subscription_periods"."credits_total")
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"actor_id" uuid,
	"actor_kind" "actor_kind" NOT NULL,
	"action" varchar(60) NOT NULL,
	"entity" varchar(40) NOT NULL,
	"entity_id" uuid,
	"before" jsonb,
	"after" jsonb,
	"request_id" varchar(64),
	"ip_hash" char(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(40) NOT NULL,
	"dedupe_key" varchar(120) NOT NULL,
	"to_email" varchar(254) NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "outbox_status" DEFAULT 'PENDING' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" varchar(500),
	"provider_message_id" varchar(120),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"user_id" uuid NOT NULL,
	"key" uuid NOT NULL,
	"endpoint" varchar(100) NOT NULL,
	"request_hash" char(64) NOT NULL,
	"response_status" smallint NOT NULL,
	"response_body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "passkey" ADD CONSTRAINT "passkey_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor" ADD CONSTRAINT "two_factor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_rules" ADD CONSTRAINT "price_rules_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_client_id_user_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_barber_id_barbers_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."barbers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_service_id_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."services"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_price_rule_id_price_rules_id_fk" FOREIGN KEY ("price_rule_id") REFERENCES "public"."price_rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_subscription_period_id_subscription_periods_id_fk" FOREIGN KEY ("subscription_period_id") REFERENCES "public"."subscription_periods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_paid_marked_by_user_id_fk" FOREIGN KEY ("paid_marked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "barbers" ADD CONSTRAINT "barbers_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_overrides" ADD CONSTRAINT "calendar_overrides_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_barber_id_barbers_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."barbers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_blocks" ADD CONSTRAINT "schedule_blocks_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_barber_id_barbers_id_fk" FOREIGN KEY ("barber_id") REFERENCES "public"."barbers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_periods" ADD CONSTRAINT "subscription_periods_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_periods" ADD CONSTRAINT "subscription_periods_marked_paid_by_user_id_fk" FOREIGN KEY ("marked_paid_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_periods" ADD CONSTRAINT "subscription_periods_activated_by_user_id_fk" FOREIGN KEY ("activated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_periods" ADD CONSTRAINT "subscription_periods_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_userId_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "passkey_userId_idx" ON "passkey" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "passkey_credentialID_idx" ON "passkey" USING btree ("credential_id");--> statement-breakpoint
CREATE INDEX "session_userId_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "twoFactor_secret_idx" ON "two_factor" USING btree ("secret");--> statement-breakpoint
CREATE INDEX "twoFactor_userId_idx" ON "two_factor" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE UNIQUE INDEX "price_rules_one_default_per_service" ON "price_rules" USING btree ("service_id") WHERE "price_rules"."active" AND "price_rules"."starts_on" IS NULL AND "price_rules"."recurring_month" IS NULL;--> statement-breakpoint
CREATE INDEX "appointments_barber_starts_idx" ON "appointments" USING btree ("barber_id","starts_at");--> statement-breakpoint
CREATE INDEX "appointments_client_starts_idx" ON "appointments" USING btree ("client_id","starts_at" DESC);--> statement-breakpoint
CREATE INDEX "appointments_confirmed_starts_idx" ON "appointments" USING btree ("starts_at") WHERE "appointments"."status" = 'CONFIRMED';--> statement-breakpoint
CREATE INDEX "appointments_pending_payment_idx" ON "appointments" USING btree ("client_id") WHERE "appointments"."payment_status" = 'PENDING';--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_overrides_date_unique" ON "calendar_overrides" USING btree ("date");--> statement-breakpoint
CREATE INDEX "schedule_blocks_barber_date_idx" ON "schedule_blocks" USING btree ("barber_id","date");--> statement-breakpoint
CREATE INDEX "time_off_period_gist" ON "time_off" USING gist ("period");--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_created_idx" ON "audit_log" USING btree ("created_at" DESC);--> statement-breakpoint
CREATE UNIQUE INDEX "email_outbox_dedupe_key_unique" ON "email_outbox" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "email_outbox_due_idx" ON "email_outbox" USING btree ("next_attempt_at") WHERE "email_outbox"."status" IN ('PENDING', 'FAILED');