import { sql } from "drizzle-orm";
import { char, check, pgTable, primaryKey, uuid, varchar } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { tstz } from "./columns";

/**
 * Dispositivos já vistos de cada funcionário, para o alerta de "dispositivo novo" (05, 5.3).
 * Guarda só o HMAC de navegador+sistema e um rótulo legível; nunca IP nem User-Agent completo.
 */
export const knownDevices = pgTable(
  "known_devices",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id),
    fingerprint: char("fingerprint", { length: 64 }).notNull(),
    label: varchar("label", { length: 80 }).notNull(),
    firstSeenAt: tstz("first_seen_at").notNull().defaultNow(),
    lastSeenAt: tstz("last_seen_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.fingerprint] }),
    check("known_devices_fingerprint_hex", sql`${t.fingerprint} ~ '^[0-9a-f]{64}$'`),
  ],
);
