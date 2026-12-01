import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { testDatabaseUrl } from "./test-database";

/**
 * Recria o schema, cria os papéis e aplica TODAS as migrations COMO app_migrator (o mesmo papel do
 * deploy real): igual no script local e no CI. Assim o caminho do migrator é exercitado (I8).
 */
export default async function setup() {
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("CREATE SCHEMA public");
    // Papéis são do cluster (idempotente); o ALTER SCHEMA do arquivo torna o migrator dono do schema.
    await client.query(readFileSync("db/roles.sql", "utf8"));
    await client.query("SET ROLE app_migrator");
    await migrate(drizzle(client), { migrationsFolder: "db/migrations" });
    await client.query("RESET ROLE");
  } finally {
    await client.end();
  }
}
