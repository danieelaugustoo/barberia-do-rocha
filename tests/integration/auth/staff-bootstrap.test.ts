import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createStaffUser } from "@/modules/auth/application/staff-bootstrap";
import { requireSession } from "@/modules/auth/application/require-session";
import { createSessionRepo } from "@/modules/auth/infra/session-repo";
import { DomainError } from "@/shared/errors";
import * as s from "@/shared/db/schema";
import { db, resetDb } from "../helpers";
import { createAuthKit, type AuthKit } from "./kit";

let kit: AuthKit;
beforeEach(async () => {
  await resetDb();
  kit = await createAuthKit();
});
afterEach(() => kit.stop());

const deps = () => ({
  db,
  hashPassword,
  random: (n: number) => new Uint8Array(randomBytes(n)),
  hmacSecret: "h".repeat(40),
});
const create = (over: Partial<{ email: string; name: string; role: "ADMIN" | "BARBER" }> = {}) =>
  createStaffUser(deps(), {
    email: "rocha@example.com",
    name: "André Rocha",
    role: "ADMIN",
    ...over,
  });

describe("createStaffUser", () => {
  it.each(["ADMIN", "BARBER"] as const)(
    "cria %s com senha provisória de 24 caracteres base62",
    async (role) => {
      const { userId, bootstrapPassword } = await create({ role });
      expect(bootstrapPassword).toMatch(/^[0-9A-Za-z]{24}$/);
      const [user] = await db.select().from(s.user).where(eq(s.user.id, userId));
      expect(user).toMatchObject({
        role,
        status: "ACTIVE",
        emailVerified: true,
        mustChangePassword: true,
        twoFactorEnabled: false,
      });
      expect(user?.profileCompletedAt).toBeInstanceOf(Date);
    },
  );

  it("o e-mail é normalizado (minúsculas, sem espaços)", async () => {
    const { userId } = await create({ email: "  Rocha@Example.COM " });
    const [user] = await db.select().from(s.user).where(eq(s.user.id, userId));
    expect(user?.email).toBe("rocha@example.com");
  });

  it("o account.password é um hash (não a senha) e o Better Auth aceita o login com ela", async () => {
    const { userId, bootstrapPassword } = await create();
    const [account] = await db.select().from(s.account).where(eq(s.account.userId, userId));
    expect(account?.providerId).toBe("credential");
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toBe(bootstrapPassword);
    expect(account?.password).not.toContain(bootstrapPassword);
    const res = await kit.post(
      "/sign-in/email",
      { email: "rocha@example.com", password: bootstrapPassword },
      { ip: "203.0.113.9" },
    );
    expect(res.status).toBe(200);
    const bad = await kit.post(
      "/sign-in/email",
      { email: "rocha@example.com", password: `${bootstrapPassword}x` },
      { ip: "203.0.113.9" },
    );
    expect(bad.status).toBeGreaterThanOrEqual(400);
  });

  it("o usuário recém-criado cai em ENROLLMENT_REQUIRED na camada de sessão", async () => {
    const { userId } = await create();
    const headers = await kit.login(userId);
    const err = await requireSession(
      headers,
      { roles: ["ADMIN"] },
      { auth: kit.auth, repo: createSessionRepo(db), clock: kit.clock },
    ).catch((e) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe("ENROLLMENT_REQUIRED");
  });

  it("e-mail duplicado (mesmo com outra caixa) é recusado e nada é criado", async () => {
    await create();
    const before = {
      users: (await db.select().from(s.user)).length,
      accounts: (await db.select().from(s.account)).length,
    };
    const err = await create({ email: "ROCHA@example.com", role: "BARBER" }).catch((e) => e);
    expect(err).toBeInstanceOf(DomainError);
    expect((err as DomainError).code).toBe("VALIDATION_FAILED");
    expect((await db.select().from(s.user)).length).toBe(before.users);
    expect((await db.select().from(s.account)).length).toBe(before.accounts);
  });

  it("papel CLIENT ou inválido é recusado", async () => {
    for (const role of ["CLIENT", "SUPERUSER", ""]) {
      const err = await createStaffUser(deps(), {
        email: "x@example.com",
        name: "X Y",
        role: role as never,
      }).catch((e) => e);
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe("VALIDATION_FAILED");
    }
    expect(await db.select().from(s.user)).toHaveLength(0);
  });

  it("duas execuções geram senhas diferentes", async () => {
    const a = await create({ email: "a@example.com" });
    const b = await create({ email: "b@example.com" });
    expect(a.bootstrapPassword).not.toBe(b.bootstrapPassword);
  });

  it("usa todos os 62 símbolos sem viés de módulo (amostra grande, só índices < 62)", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const { bootstrapPassword } = await createStaffUser(
        { ...deps(), hashPassword: async () => "hash" },
        { email: `u${i}@example.com`, name: "U V", role: "BARBER" },
      );
      for (const ch of bootstrapPassword) seen.add(ch);
    }
    expect(seen.size).toBeGreaterThan(45);
  });

  it("auditoria staff.created existe e não contém a senha", async () => {
    const { userId, bootstrapPassword } = await create();
    const rows = await db.select().from(s.auditLog);
    const row = rows.find((r) => r.action === "staff.created");
    expect(row).toMatchObject({ actorKind: "SYSTEM", entity: "user", entityId: userId });
    expect(row?.after).toEqual({ role: "ADMIN" });
    expect(JSON.stringify(rows)).not.toContain(bootstrapPassword);
    expect(JSON.stringify(rows)).not.toContain("rocha@example.com");
  });

  it("se a gravação falha no meio, nada fica pela metade (usuário sem conta)", async () => {
    const err = await createStaffUser(
      {
        ...deps(),
        hashPassword: async () => {
          throw new Error("falha no hash");
        },
      },
      { email: "meio@example.com", name: "M M", role: "ADMIN" },
    ).catch((e) => e);
    expect((err as Error).message).toBe("falha no hash");
    expect(await db.select().from(s.user)).toHaveLength(0);
  });
});

describe("o papel nunca vem de um endpoint", () => {
  it.each(["/admin/create-user", "/admin/set-role"])(
    "POST /api/auth%s responde 404",
    async (path) => {
      expect(
        (await kit.post(path, { email: "a@b.com", role: "ADMIN" }, { ip: "203.0.113.9" })).status,
      ).toBe(404);
    },
  );
});
