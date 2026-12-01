import { sql } from "drizzle-orm";
import { customType, timestamp, uuid } from "drizzle-orm/pg-core";
import { uuidv7 } from "../../id";

/** Chave primária uuid: v7 gerado no app; o default do banco só serve a SQL manual e seeds. */
export const pk = () =>
  uuid("id")
    .primaryKey()
    .default(sql`gen_random_uuid()`)
    .$defaultFn(() => uuidv7());

/** timestamptz (03, 3.1). */
export const tstz = (name: string) => timestamp(name, { withTimezone: true });

export const createdAt = () => tstz("created_at").notNull().defaultNow();
export const updatedAt = () =>
  tstz("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const tstzrange = customType<{ data: string; driverData: string }>({
  dataType: () => "tstzrange",
});
