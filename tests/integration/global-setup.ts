import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { testDatabaseUrl } from "./test-database";

/** Cria os papéis, recria o schema e aplica TODAS as migrations: igual no script local e no CI. */
export default async function setup() {
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  try {
    // Papéis são do cluster (não do schema): criados uma vez e idempotentes, como em produção.
    await client.query(readFileSync("db/roles.sql", "utf8"));
    await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("CREATE SCHEMA public");
    await migrate(drizzle(client), { migrationsFolder: "db/migrations" });
  } finally {
    await client.end();
  }
}
