import { sql } from "drizzle-orm";
import {
  bigint,
  char,
  index,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createdAt, pk, tstz } from "./columns";
import { actorKind, outboxStatus } from "./enums";

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    userId: uuid("user_id").notNull(),
    key: uuid("key").notNull(),
    endpoint: varchar("endpoint", { length: 100 }).notNull(),
    requestHash: char("request_hash", { length: 64 }).notNull(),
    responseStatus: smallint("response_status").notNull(),
    responseBody: jsonb("response_body").notNull(),
    createdAt: createdAt(),
    expiresAt: tstz("expires_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

export const emailOutbox = pgTable(
  "email_outbox",
  {
    id: pk(),
    kind: varchar("kind", { length: 40 }).notNull(),
    dedupeKey: varchar("dedupe_key", { length: 120 }).notNull(),
    toEmail: varchar("to_email", { length: 254 }).notNull(),
    payload: jsonb("payload").notNull(),
    status: outboxStatus("status").notNull().default("PENDING"),
    attempts: smallint("attempts").notNull().default(0),
    nextAttemptAt: tstz("next_attempt_at").notNull().defaultNow(),
    lastError: varchar("last_error", { length: 500 }),
    providerMessageId: varchar("provider_message_id", { length: 120 }),
    createdAt: createdAt(),
    sentAt: tstz("sent_at"),
  },
  (t) => [
    uniqueIndex("email_outbox_dedupe_key_unique").on(t.dedupeKey),
    index("email_outbox_due_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.status} IN ('PENDING', 'FAILED')`),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    actorId: uuid("actor_id"),
    actorKind: actorKind("actor_kind").notNull(),
    action: varchar("action", { length: 60 }).notNull(),
    entity: varchar("entity", { length: 40 }).notNull(),
    entityId: uuid("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    requestId: varchar("request_id", { length: 64 }),
    ipHash: char("ip_hash", { length: 64 }),
    createdAt: createdAt(),
  },
  (t) => [
    index("audit_log_entity_idx").on(t.entity, t.entityId),
    index("audit_log_created_idx").on(sql`${t.createdAt} DESC`),
  ],
);
