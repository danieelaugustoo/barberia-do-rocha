import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { requireSession } from "@/modules/auth/application/require-session";
import { createSessionRepo } from "@/modules/auth/infra/session-repo";
import type { SessionOpts } from "@/modules/auth/domain/session-types";
import { DomainError, type ErrorCode } from "@/shared/errors";
import * as s from "@/shared/db/schema";
import { asRole, db, resetDb } from "../helpers";
import { createAuthKit, type AuthKit } from "./kit";

let kit: AuthKit;
beforeEach(async () => {
  await resetDb();
  kit = await createAuthKit();
});
afterEach(() => kit.stop());

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

async function makeUser(over: Partial<typeof s.user.$inferInsert> = {}) {
  const [u] = await db
    .insert(s.user)
    .values({
      name: "Pessoa Teste",
      email: `u${Math.random().toString(36).slice(2, 10)}@example.com`,
      emailVerified: true,
      profileCompletedAt: new Date("2027-01-01T00:00:00Z"),
      ...over,
    })
    .returning();
  return u!;
}

const call = (headers: Headers, opts: SessionOpts = {}) =>
  requireSession(headers, opts, { auth: kit.auth, repo: createSessionRepo(db), clock: kit.clock });
const codeOf = async (p: Promise<unknown>): Promise<ErrorCode | undefined> =>
  p.then(
    () => undefined,
    (e) =>
      e instanceof DomainError
        ? e.code
        : (() => {
            throw e;
          })(),
  );
const advance = (ms: number) => kit.clock.advance(ms / 1000);

describe("requireSession: identificação e papel", () => {
  it("sem cookie: UNAUTHENTICATED", async () => {
    expect(await codeOf(call(new Headers()))).toBe("UNAUTHENTICATED");
  });

  it("cliente válido: devolve a sessão com papel, perfil e fresh", async () => {
    const u = await makeUser();
    const session = await call(await kit.login(u.id));
    expect(session).toMatchObject({
      userId: u.id,
      email: u.email,
      role: "CLIENT",
      profileComplete: true,
      fresh: true,
      enrolled: true,
    });
  });

  it("cliente em rota de ADMIN: FORBIDDEN", async () => {
    const u = await makeUser();
    expect(await codeOf(call(await kit.login(u.id), { roles: ["ADMIN"] }))).toBe("FORBIDDEN");
  });
});

describe("requireSession: status é relido do banco a cada chamada (Review Focus 4)", () => {
  it("bloqueado depois de logar: ACCOUNT_BLOCKED na chamada seguinte", async () => {
    const u = await makeUser();
    const h = await kit.login(u.id);
    await call(h);
    await db.update(s.user).set({ status: "BLOCKED" }).where(eq(s.user.id, u.id));
    expect(await codeOf(call(h))).toBe("ACCOUNT_BLOCKED");
  });

  it("revokeAllSessions derruba todas as sessões: UNAUTHENTICATED", async () => {
    const u = await makeUser();
    const h = await kit.login(u.id);
    await createSessionRepo(db).revokeAllSessions(u.id);
    expect(await codeOf(call(h))).toBe("UNAUTHENTICATED");
    expect(await db.select().from(s.session)).toHaveLength(0);
  });

  it("ANONYMIZED: sessão antiga é recusada e sessão nova nem nasce", async () => {
    const u = await makeUser();
    const h = await kit.login(u.id);
    await db.update(s.user).set({ status: "ANONYMIZED" }).where(eq(s.user.id, u.id));
    expect(await codeOf(call(h))).toBe("ACCOUNT_BLOCKED");
    await expect(kit.login(u.id)).rejects.toThrow();
  });
});

describe("requireSession: perfil do cliente", () => {
  it("sem profile_completed_at: PROFILE_INCOMPLETE; com allowIncompleteProfile passa", async () => {
    const u = await makeUser({ profileCompletedAt: null });
    const h = await kit.login(u.id);
    expect(await codeOf(call(h))).toBe("PROFILE_INCOMPLETE");
    expect(await call(h, { allowIncompleteProfile: true })).toMatchObject({
      profileComplete: false,
    });
  });
});

describe("requireSession: duração da sessão (Review Focus 3)", () => {
  it("funcionário parado por 30 min: UNAUTHENTICATED e a sessão é apagada", async () => {
    const u = await makeUser({ role: "ADMIN" });
    const h = await kit.login(u.id);
    advance(30 * MIN + 1000);
    expect(await codeOf(call(h, { allowUnenrolledStaff: true }))).toBe("UNAUTHENTICATED");
    expect(await db.select().from(s.session)).toHaveLength(0);
  });

  it("funcionário ativo (chamada a cada 10 min) cai às 8 h, não antes", async () => {
    const u = await makeUser({ role: "ADMIN" });
    const h = await kit.login(u.id);
    for (let t = 10; t < 480; t += 10) {
      advance(10 * MIN);
      expect(await codeOf(call(h, { allowUnenrolledStaff: true })), `aos ${t} min`).toBeUndefined();
    }
    advance(10 * MIN);
    expect(await codeOf(call(h, { allowUnenrolledStaff: true }))).toBe("UNAUTHENTICATED");
  });

  it("cliente com sessão de 29 dias e 23 h ainda vale e é estendida", async () => {
    const u = await makeUser();
    const h = await kit.login(u.id);
    advance(29 * DAY + 23 * HOUR);
    await call(h);
    const [row] = await db.select().from(s.session);
    expect(row!.expiresAt.getTime()).toBe(kit.clock.now().getTime() + 30 * DAY);
  });

  it("cliente não grava a sessão a cada chamada", async () => {
    const u = await makeUser();
    const h = await kit.login(u.id);
    const [before] = await db.select().from(s.session);
    advance(5 * MIN);
    await call(h);
    await call(h);
    const [after] = await db.select().from(s.session);
    expect(after!.expiresAt).toEqual(before!.expiresAt);
    expect(after!.updatedAt).toEqual(before!.updatedAt);
  });

  it("last_activity_at é gravado no máximo uma vez por dia", async () => {
    const u = await makeUser();
    const h = await kit.login(u.id);
    await call(h);
    const first = (await db.select().from(s.user).where(eq(s.user.id, u.id)))[0]!.lastActivityAt;
    expect(first).not.toBeNull();
    advance(2 * HOUR);
    await call(h);
    const second = (await db.select().from(s.user).where(eq(s.user.id, u.id)))[0]!.lastActivityAt;
    expect(second).toEqual(first);
    advance(DAY);
    await call(h);
    const third = (await db.select().from(s.user).where(eq(s.user.id, u.id)))[0]!.lastActivityAt;
    expect(third!.getTime()).toBeGreaterThan(first!.getTime());
  });
});

describe("requireSession: inscrição de funcionário e step-up", () => {
  it("funcionário sem inscrição: ENROLLMENT_REQUIRED; com allowUnenrolledStaff passa como não inscrito", async () => {
    const u = await makeUser({ role: "ADMIN" });
    const h = await kit.login(u.id);
    expect(await codeOf(call(h))).toBe("ENROLLMENT_REQUIRED");
    expect(await call(h, { allowUnenrolledStaff: true })).toMatchObject({ enrolled: false });
  });

  it("funcionário com TOTP e passkey e senha trocada passa inscrito", async () => {
    const u = await makeUser({ role: "ADMIN", twoFactorEnabled: true });
    await db.insert(s.passkey).values({
      userId: u.id,
      publicKey: "pk",
      credentialID: "cred",
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
    });
    expect(await call(await kit.login(u.id))).toMatchObject({ role: "ADMIN", enrolled: true });
  });

  it("senha provisória pendente conta como não inscrito", async () => {
    const u = await makeUser({ role: "BARBER", twoFactorEnabled: true, mustChangePassword: true });
    await db.insert(s.passkey).values({
      userId: u.id,
      publicKey: "pk",
      credentialID: "cred",
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
    });
    expect(await codeOf(call(await kit.login(u.id)))).toBe("ENROLLMENT_REQUIRED");
  });

  it("fresh só nos 10 primeiros minutos; depois, STEP_UP_REQUIRED quando exigido", async () => {
    const u = await makeUser({ role: "ADMIN" });
    const h = await kit.login(u.id);
    const opts = { allowUnenrolledStaff: true, fresh: true };
    advance(9 * MIN);
    expect(await call(h, opts)).toMatchObject({ fresh: true });
    advance(2 * MIN);
    expect(await codeOf(call(h, opts))).toBe("STEP_UP_REQUIRED");
    expect(await call(h, { allowUnenrolledStaff: true })).toMatchObject({ fresh: false });
  });
});

describe("repositório de sessão com o papel do app em produção", () => {
  it("app_runtime lê, atualiza e revoga sem erro de permissão", async () => {
    const u = await makeUser();
    await kit.login(u.id);
    const [row] = await db.select().from(s.session);
    await asRole("app_runtime", async (c) => {
      const repo = createSessionRepo(drizzle(c, { schema: s }));
      expect(await repo.loadUser(u.id)).toMatchObject({ id: u.id, passkeyCount: 0 });
      expect(await repo.loadSession(row!.id)).toMatchObject({ id: row!.id });
      await repo.updateExpiry(row!.id, new Date("2027-03-01T00:00:00Z"));
      await repo.touchActivity(u.id, new Date("2027-01-15T15:00:00Z"));
      await repo.revokeSession(row!.id);
      await repo.revokeAllSessions(u.id);
    });
    expect(await db.select().from(s.session)).toHaveLength(0);
  });
});
