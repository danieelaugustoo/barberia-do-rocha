import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as s from "@/shared/db/schema";
import { db, resetDb } from "../helpers";
import { STAFF_PW } from "../../helpers/fake-credentials";
import { APP_URL, createAuthKit, type AuthKit } from "./kit";

const holder = vi.hoisted(() => ({ container: undefined as unknown }));
vi.mock("@/server/container", () => ({ getContainer: () => holder.container }));

import { GET as adminMe } from "@/app/api/v1/admin/me/route";
import { POST as revokeOthers } from "@/app/api/v1/admin/sessions/revoke-others/route";

let kit: AuthKit;
beforeEach(async () => {
  await resetDb();
  kit = await createAuthKit();
  holder.container = kit.container;
});
afterEach(() => kit.stop());

const req = (method: "GET" | "POST", url: string, headers: Headers) => {
  const h = new Headers(headers);
  h.set("origin", APP_URL);
  h.set("x-nf-client-connection-ip", "203.0.113.60");
  if (method === "POST") h.set("content-type", "application/json");
  return new Request(`${APP_URL}${url}`, {
    method,
    headers: h,
    body: method === "POST" ? "{}" : undefined,
  });
};

async function staff(over: { enrolled: boolean; role?: "ADMIN" | "BARBER" }) {
  const id = await kit.seedStaff({
    email: `${(over.role ?? "ADMIN").toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@example.com`,
    role: over.role ?? "ADMIN",
    password: STAFF_PW,
  });
  if (over.enrolled) {
    await db
      .update(s.user)
      .set({ twoFactorEnabled: true, mustChangePassword: false })
      .where(eq(s.user.id, id));
    await db.insert(s.passkey).values({
      id: crypto.randomUUID(),
      userId: id,
      publicKey: "k",
      credentialID: crypto.randomUUID(),
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
    });
  }
  return { id, headers: await kit.login(id) };
}

describe("GET /api/v1/admin/me", () => {
  it("funcionário não inscrito: 403 ENROLLMENT_REQUIRED", async () => {
    const u = await staff({ enrolled: false });
    const res = await adminMe(req("GET", "/api/v1/admin/me", u.headers));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("ENROLLMENT_REQUIRED");
  });

  it.each(["ADMIN", "BARBER"] as const)("%s inscrito: 200", async (role) => {
    const u = await staff({ enrolled: true, role });
    const res = await adminMe(req("GET", "/api/v1/admin/me", u.headers));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: u.id, role, enrolled: true });
  });

  it("cliente: 403 FORBIDDEN; sem sessão: 401", async () => {
    const [c] = await db
      .insert(s.user)
      .values({
        name: "c",
        email: "c@example.com",
        emailVerified: true,
        profileCompletedAt: new Date(),
      })
      .returning();
    const client = await adminMe(req("GET", "/api/v1/admin/me", await kit.login(c!.id)));
    expect(client.status).toBe(403);
    expect((await client.json()).code).toBe("FORBIDDEN");
    expect((await adminMe(req("GET", "/api/v1/admin/me", new Headers()))).status).toBe(401);
  });
});

describe("POST /api/v1/admin/sessions/revoke-others (ação sensível)", () => {
  it("sessão recente: encerra as outras e mantém a atual", async () => {
    const u = await staff({ enrolled: false });
    await kit.login(u.id); // segunda sessão
    await kit.login(u.id); // terceira
    expect(await db.select().from(s.session).where(eq(s.session.userId, u.id))).toHaveLength(3);
    const res = await revokeOthers(req("POST", "/api/v1/admin/sessions/revoke-others", u.headers));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revoked: 2 });
    expect(await db.select().from(s.session).where(eq(s.session.userId, u.id))).toHaveLength(1);
  });

  it("sessão com mais de 10 minutos: 403 STEP_UP_REQUIRED e nada é encerrado", async () => {
    const u = await staff({ enrolled: false });
    await kit.login(u.id);
    kit.clock.advance(11 * 60);
    const res = await revokeOthers(req("POST", "/api/v1/admin/sessions/revoke-others", u.headers));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("STEP_UP_REQUIRED");
    expect(await db.select().from(s.session).where(eq(s.session.userId, u.id))).toHaveLength(2);
  });

  it("cliente não usa a rota (403) e sem origem confiável é CSRF (403)", async () => {
    const [c] = await db
      .insert(s.user)
      .values({
        name: "c",
        email: "c2@example.com",
        emailVerified: true,
        profileCompletedAt: new Date(),
      })
      .returning();
    const h = await kit.login(c!.id);
    expect(
      (await revokeOthers(req("POST", "/api/v1/admin/sessions/revoke-others", h))).status,
    ).toBe(403);
    const u = await staff({ enrolled: false });
    const noOrigin = new Request(`${APP_URL}/api/v1/admin/sessions/revoke-others`, {
      method: "POST",
      headers: u.headers,
      body: "{}",
    });
    const res = await revokeOthers(noOrigin);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("CSRF_REJECTED");
  });
});
