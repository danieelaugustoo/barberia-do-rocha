// Uso: pnpm db:seed:base | pnpm db:seed:dev  (lê DATABASE_URL do ambiente)
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../../src/shared/db/schema";
import { seedBase } from "./base";
import { seedDev } from "./dev";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL não definida");
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  const db = drizzle(pool, { schema });
  try {
    const target = process.argv[2];
    if (target === "base") {
      await seedBase(db);
    } else if (target === "dev") {
      const allowedHosts = (process.env.DEV_SEED_ALLOWED_HOSTS ?? "").split(",").filter(Boolean);
      await seedDev(db, { now: new Date(), databaseUrl, allowedHosts });
    } else {
      throw new Error("uso: run.ts base | dev");
    }
    console.log(`seed ${target}: ok`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
