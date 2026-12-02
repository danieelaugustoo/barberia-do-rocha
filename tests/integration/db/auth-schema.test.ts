import { beforeEach, describe, expect, it } from "vitest";
import { asRole, pool, resetDb, sqlCode } from "../helpers";

const FP = "a".repeat(64);
async function newUser(email = "func@example.com") {
  const { rows } = await pool.query(
    `INSERT INTO "user" (name, email, email_verified) VALUES ('Func', $1, true) RETURNING id, must_change_password`,
    [email],
  );
  return rows[0] as { id: string; must_change_password: boolean };
}

beforeEach(resetDb);

describe("campos novos da fase 2", () => {
  it("user.must_change_password nasce false", async () => {
    expect((await newUser()).must_change_password).toBe(false);
  });

  it("session guarda max_expires_at e aceita nulo (cliente não tem teto)", async () => {
    const u = await newUser();
    const insert = (maxExpiresAt: string | null) =>
      pool.query(
        `INSERT INTO session (expires_at, token, updated_at, user_id, max_expires_at) VALUES (now() + interval '1 day', $1, now(), $2, $3) RETURNING max_expires_at`,
        [`tok-${Math.random()}`, u.id, maxExpiresAt],
      );
    expect((await insert(null)).rows[0].max_expires_at).toBeNull();
    expect((await insert("2027-01-15T20:00:00Z")).rows[0].max_expires_at).toBeInstanceOf(Date);
  });
});

describe("known_devices", () => {
  const insert = (userId: string, fp = FP, label = "Chrome em Windows") =>
    pool.query(`INSERT INTO known_devices (user_id, fingerprint, label) VALUES ($1, $2, $3)`, [
      userId,
      fp,
      label,
    ]);

  it("um registro por usuário e dispositivo; outro usuário pode ter o mesmo", async () => {
    const a = await newUser("a@example.com");
    const b = await newUser("b@example.com");
    await insert(a.id);
    await expect(insert(a.id)).rejects.toMatchObject({ code: "23505" });
    await expect(insert(b.id)).resolves.toBeTruthy();
  });

  it("rótulo de até 80 caracteres e impressão digital de 64 hexadecimais", async () => {
    const a = await newUser();
    await expect(insert(a.id, "b".repeat(64), "x".repeat(81))).rejects.toMatchObject({
      code: "22001",
    });
    await expect(insert(a.id, "não-é-hex".padEnd(64, "z"))).rejects.toMatchObject({
      code: "23514",
    });
    await expect(insert(a.id, "c".repeat(63))).rejects.toMatchObject({ code: "23514" });
    await expect(insert(a.id, "d".repeat(64), "x".repeat(80))).resolves.toBeTruthy();
  });

  it("first_seen_at e last_seen_at nascem preenchidos", async () => {
    const a = await newUser();
    await insert(a.id);
    const { rows } = await pool.query("SELECT first_seen_at, last_seen_at FROM known_devices");
    expect(rows[0].first_seen_at).toBeInstanceOf(Date);
    expect(rows[0].last_seen_at).toBeInstanceOf(Date);
  });

  it("app_runtime lê e escreve; app_readonly NÃO lê (dado pessoal de dispositivo)", async () => {
    const a = await newUser();
    await asRole("app_runtime", async (c) => {
      await c.query(
        `INSERT INTO known_devices (user_id, fingerprint, label) VALUES ($1, $2, 'Safari em iPhone')`,
        [a.id, FP],
      );
      expect((await c.query("SELECT label FROM known_devices")).rows).toEqual([
        { label: "Safari em iPhone" },
      ]);
      await c.query("UPDATE known_devices SET last_seen_at = now()");
    });
    await asRole("app_readonly", async (c) => {
      expect(await sqlCode(c, "SELECT * FROM known_devices")).toBe("42501");
    });
  });
});
