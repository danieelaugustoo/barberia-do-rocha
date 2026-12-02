import { writeFileSync } from "node:fs";
import { Client } from "pg";
import setupSchema from "../integration/global-setup";
import { E2E_DATABASE_URL, OUTBOX } from "./env";

/** Cria o banco do E2E se faltar, recria o schema (como no teste de integração) e zera os e-mails. */
export default async function globalSetup() {
  const url = new URL(E2E_DATABASE_URL);
  const name = url.pathname.replace(/^\//, "");
  if (!name.endsWith("_test") || !["localhost", "127.0.0.1"].includes(url.hostname))
    throw new Error(
      "O banco do E2E tem de ser local e terminar em _test (o setup recria o schema).",
    );
  const admin = new Client({ connectionString: E2E_DATABASE_URL.replace(`/${name}`, "/postgres") });
  await admin.connect();
  try {
    const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }
  process.env.DATABASE_URL = E2E_DATABASE_URL; // o setup de integração lê daqui
  await setupSchema();
  writeFileSync(OUTBOX, "");
}
