import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { beforeEach, describe, expect, it } from "vitest";
import { recordAudit } from "@/modules/audit";
import * as s from "@/shared/db/schema";
import { db, resetDb } from "../helpers";
import { testDatabaseUrl } from "../test-database";

const SECRET = "a".repeat(40);
const IP = "203.0.113.77";
beforeEach(resetDb);

describe("recordAudit", () => {
  it("grava ip_hash de 64 hex e nenhuma coluna contém o IP puro", async () => {
    await recordAudit(
      db,
      {
        actorId: null,
        actorKind: "SYSTEM",
        action: "auth.login_failed",
        entity: "user",
        requestId: "req-1",
        ip: IP,
        after: { reason: "senha errada", password: "nao-pode-aparecer" },
      },
      { hmacSecret: SECRET },
    );
    const [row] = await db.select().from(s.auditLog);
    expect(row?.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(IP);
    expect(JSON.stringify(row)).not.toContain("nao-pode-aparecer");
    expect(row?.after).toEqual({ reason: "senha errada", password: "[removido]" });
    expect(row?.requestId).toBe("req-1");
  });

  it("o mesmo IP gera o mesmo hash e IPs diferentes geram hashes diferentes", async () => {
    const entry = { actorId: null, actorKind: "SYSTEM", action: "x.y", entity: "x" } as const;
    await recordAudit(db, { ...entry, ip: IP }, { hmacSecret: SECRET });
    await recordAudit(db, { ...entry, ip: IP }, { hmacSecret: SECRET });
    await recordAudit(db, { ...entry, ip: "203.0.113.78" }, { hmacSecret: SECRET });
    const hashes = (await db.select().from(s.auditLog)).map((r) => r.ipHash);
    expect(hashes[0]).toBe(hashes[1]);
    expect(hashes[0]).not.toBe(hashes[2]);
  });

  it("sem IP: ip_hash nulo; sem before/after: colunas nulas", async () => {
    await recordAudit(
      db,
      { actorId: null, actorKind: "CLIENT", action: "x.y", entity: "x" },
      { hmacSecret: SECRET },
    );
    const [row] = await db.select().from(s.auditLog);
    expect(row).toMatchObject({ ipHash: null, before: null, after: null, entityId: null });
  });

  it("participa da transação: se ela desfaz, a auditoria também desfaz", async () => {
    await expect(
      db.transaction(async (tx) => {
        await recordAudit(
          tx,
          { actorId: null, actorKind: "SYSTEM", action: "x.y", entity: "x" },
          { hmacSecret: SECRET },
        );
        throw new Error("desfaz");
      }),
    ).rejects.toThrow("desfaz");
    expect(await db.select().from(s.auditLog)).toHaveLength(0);
  });

  it("app_runtime consegue gravar pela função e continua sem UPDATE/DELETE", async () => {
    const client = new Client({ connectionString: testDatabaseUrl() });
    await client.connect();
    try {
      await client.query("SET ROLE app_runtime");
      await recordAudit(
        drizzle(client, { schema: s }),
        {
          actorId: null,
          actorKind: "ADMIN",
          action: "price_rule.updated",
          entity: "price_rule",
          ip: IP,
        },
        { hmacSecret: SECRET },
      );
      expect((await client.query("SELECT count(*)::int AS n FROM audit_log")).rows[0].n).toBe(1);
      await expect(client.query("UPDATE audit_log SET action = 'x'")).rejects.toMatchObject({
        code: "42501",
      });
      await expect(client.query("DELETE FROM audit_log")).rejects.toMatchObject({ code: "42501" });
    } finally {
      await client.end();
    }
  });
});
