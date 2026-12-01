import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool, resetDb } from "../helpers";
import { testDatabaseUrl } from "../test-database";

// SET ROLE no superusuário de teste: valida os privilégios de cada papel sem depender de senha.
async function asRole<T>(role: string, fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ connectionString: testDatabaseUrl() });
  await c.connect();
  try {
    await c.query(`SET ROLE ${role}`);
    return await fn(c);
  } finally {
    await c.end();
  }
}
const codeOf = async (c: Client, sql: string) => {
  try {
    await c.query(sql);
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return undefined;
};
const DENIED = "42501";

beforeAll(resetDb);
afterAll(async () => {
  await pool.query("DROP TABLE IF EXISTS tmp_future_table");
});

describe("app_runtime (privilégio mínimo)", () => {
  it("faz DML nas tabelas de domínio", async () => {
    await asRole("app_runtime", async (c) => {
      await c.query("INSERT INTO barbers (display_name) VALUES ('Teste')");
      expect((await c.query("SELECT count(*)::int AS n FROM barbers")).rows[0].n).toBe(1);
      await c.query("UPDATE barbers SET active = false");
      await c.query("DELETE FROM barbers");
    });
  });

  it("audit_log é append-only: insere e lê, mas não altera, apaga nem trunca", async () => {
    await asRole("app_runtime", async (c) => {
      await c.query(
        "INSERT INTO audit_log (actor_kind, action, entity) VALUES ('SYSTEM', 'x.created', 'x')",
      );
      expect((await c.query("SELECT count(*)::int AS n FROM audit_log")).rows[0].n).toBe(1);
      expect(await codeOf(c, "UPDATE audit_log SET action = 'adulterado'")).toBe(DENIED);
      expect(await codeOf(c, "DELETE FROM audit_log")).toBe(DENIED);
      expect(await codeOf(c, "TRUNCATE audit_log")).toBe(DENIED);
    });
  });

  it("não executa DDL", async () => {
    await asRole("app_runtime", async (c) => {
      expect(await codeOf(c, "CREATE TABLE public.intruso (a int)")).toBe(DENIED);
      expect(await codeOf(c, "DROP TABLE barbers")).toBe(DENIED);
      expect(await codeOf(c, "ALTER TABLE barbers ADD COLUMN extra int")).toBe(DENIED);
    });
  });

  it("tabelas criadas depois (futuras migrations) já nascem com DML para o runtime", async () => {
    await pool.query("CREATE TABLE tmp_future_table (x int)");
    await asRole("app_runtime", async (c) => {
      await c.query("INSERT INTO tmp_future_table (x) VALUES (1)");
      expect((await c.query("SELECT x FROM tmp_future_table")).rows).toEqual([{ x: 1 }]);
    });
  });
});

describe("app_readonly", () => {
  it("lê, mas não escreve", async () => {
    await asRole("app_readonly", async (c) => {
      await c.query("SELECT count(*) FROM appointments");
      expect(await codeOf(c, "INSERT INTO barbers (display_name) VALUES ('x')")).toBe(DENIED);
      expect(await codeOf(c, "UPDATE barbers SET active = false")).toBe(DENIED);
      expect(await codeOf(c, "DELETE FROM barbers")).toBe(DENIED);
    });
  });
});
