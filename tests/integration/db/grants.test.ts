import { Client } from "pg";
import { beforeAll, describe, expect, it } from "vitest";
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
});

describe("app_readonly", () => {
  it("lê, mas não escreve", async () => {
    await asRole("app_readonly", async (c) => {
      await c.query("SELECT count(*) FROM appointments");
      expect(await codeOf(c, "INSERT INTO barbers (display_name) VALUES ('x')")).toBe(DENIED);
      expect(await codeOf(c, "UPDATE barbers SET active = false")).toBe(DENIED);
      expect(await codeOf(c, "DELETE FROM barbers")).toBe(DENIED);
      expect(await codeOf(c, "TRUNCATE barbers")).toBe(DENIED);
      expect(await codeOf(c, "CREATE TABLE public.intruso (a int)")).toBe(DENIED);
    });
  });

  it("I4: não lê tokens de sessão, hash de senha, segredos 2FA, códigos nem passkeys", async () => {
    await asRole("app_readonly", async (c) => {
      for (const table of ["session", "account", "verification", "two_factor", "passkey"]) {
        expect(await codeOf(c, `SELECT * FROM ${table}`)).toBe(DENIED);
      }
      await c.query('SELECT id, name FROM "user"'); // suporte ainda enxerga quem é o cliente
    });
  });
});

describe("papéis e migrações (I8)", () => {
  it("nenhum papel do app é superusuário nem pode criar papéis ou bancos", async () => {
    const { rows } = await pool.query(
      "SELECT rolname, rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname IN ('app_migrator','app_runtime','app_readonly') ORDER BY rolname",
    );
    expect(rows.map((r) => r.rolname)).toEqual(["app_migrator", "app_readonly", "app_runtime"]);
    expect(rows.every((r) => !r.rolsuper && !r.rolcreaterole && !r.rolcreatedb)).toBe(true);
  });

  it("as migrações rodam como app_migrator: ele é dono do schema e das tabelas", async () => {
    const schemaOwner = await pool.query(
      "SELECT nspowner::regrole::text AS owner FROM pg_namespace WHERE nspname = 'public'",
    );
    expect(schemaOwner.rows[0].owner).toBe("app_migrator");
    const tableOwner = await pool.query(
      "SELECT DISTINCT tableowner FROM pg_tables WHERE schemaname = 'public'",
    );
    expect(tableOwner.rows).toEqual([{ tableowner: "app_migrator" }]);
  });

  it("app_migrator faz DDL, e a tabela criada por ele já nasce com DML para o runtime", async () => {
    await asRole("app_migrator", async (c) => {
      await c.query("CREATE TABLE public.tmp_migrator_table (x int)");
    });
    try {
      await asRole("app_runtime", async (c) => {
        await c.query("INSERT INTO tmp_migrator_table (x) VALUES (7)");
        expect((await c.query("SELECT x FROM tmp_migrator_table")).rows).toEqual([{ x: 7 }]);
      });
      await asRole("app_readonly", async (c) => {
        expect((await c.query("SELECT x FROM tmp_migrator_table")).rows).toEqual([{ x: 7 }]);
      });
    } finally {
      await pool.query("DROP TABLE IF EXISTS tmp_migrator_table");
    }
  });
});
