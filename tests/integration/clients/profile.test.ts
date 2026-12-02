import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as s from "@/shared/db/schema";
import { db, resetDb } from "../helpers";
import { APP_URL, createAuthKit, type AuthKit } from "../auth/kit";

// As rotas pedem o container ao app; aqui ele é o do kit de teste (banco de teste, relógio, Redis em memória).
const holder = vi.hoisted(() => ({ container: undefined as unknown }));
vi.mock("@/server/container", () => ({ getContainer: () => holder.container }));

import { GET } from "@/app/api/v1/me/route";
import { POST } from "@/app/api/v1/me/profile/route";

let kit: AuthKit;
beforeEach(async () => {
  await resetDb();
  kit = await createAuthKit();
  holder.container = kit.container;
});
afterEach(() => kit.stop());

const valid = {
  name: "Ana Souza",
  phone: "(11) 91234-5678",
  acceptTerms: true,
  marketingOptIn: true,
};

async function client(over: Partial<typeof s.user.$inferInsert> = {}) {
  const [u] = await db
    .insert(s.user)
    .values({ name: "ana", email: "ana@example.com", emailVerified: true, ...over })
    .returning();
  return { user: u!, headers: await kit.login(u!.id) };
}

function req(method: "GET" | "POST", url: string, headers: Headers | null, body?: unknown) {
  const h = new Headers(headers ?? undefined);
  h.set("origin", APP_URL);
  h.set("x-nf-client-connection-ip", "203.0.113.50");
  if (body !== undefined) h.set("content-type", "application/json");
  return new Request(`${APP_URL}${url}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const post = (headers: Headers | null, body: unknown) =>
  POST(req("POST", "/api/v1/me/profile", headers, body));
const me = (headers: Headers | null) => GET(req("GET", "/api/v1/me", headers));
// Campos que o cliente poderia tentar mexer; `last_activity_at` muda por desenho (1 vez por dia).
const guarded = (u: typeof s.user.$inferSelect) => ({
  name: u.name,
  email: u.email,
  role: u.role,
  status: u.status,
  phoneE164: u.phoneE164,
  marketingOptIn: u.marketingOptIn,
  profileCompletedAt: u.profileCompletedAt,
  termsAcceptedAt: u.termsAcceptedAt,
  termsVersion: u.termsVersion,
});
const row = async (id: string) => (await db.select().from(s.user).where(eq(s.user.id, id)))[0]!;

describe("POST /api/v1/me/profile e GET /api/v1/me", () => {
  it("perfil incompleto completa; GET /me passa a profileComplete: true; o telefone vai em E.164", async () => {
    const { user, headers } = await client();
    const before = await me(headers);
    expect(await before.json()).toMatchObject({
      id: user.id,
      role: "CLIENT",
      profileComplete: false,
    });

    const res = await post(headers, { ...valid, name: "  Ana Souza " });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ profileComplete: true });
    expect(res.headers.get("cache-control")).toBe("no-store");

    const saved = await row(user.id);
    expect(saved).toMatchObject({
      name: "Ana Souza",
      phoneE164: "+5511912345678",
      marketingOptIn: true,
      termsVersion: "2026-12",
    });
    expect(saved.profileCompletedAt).not.toBeNull();
    expect(saved.termsAcceptedAt).not.toBeNull();

    const after = await me(headers);
    expect(await after.json()).toMatchObject({ profileComplete: true, name: "Ana Souza" });
  });

  it("reenviar corrige nome e telefone, mas não reescreve a conclusão nem o aceite dos termos", async () => {
    const { user, headers } = await client();
    await post(headers, valid);
    const first = await row(user.id);
    kit.clock.advance(3600);
    const res = await post(headers, {
      ...valid,
      name: "Ana S.",
      phone: "21987654321",
      marketingOptIn: false,
    });
    expect(res.status).toBe(200);
    const second = await row(user.id);
    expect(second).toMatchObject({
      name: "Ana S.",
      phoneE164: "+5521987654321",
      marketingOptIn: false,
    });
    expect(second.profileCompletedAt).toEqual(first.profileCompletedAt);
    expect(second.termsAcceptedAt).toEqual(first.termsAcceptedAt);
  });

  it.each([
    ["role", "ADMIN"],
    ["status", "ACTIVE"],
    ["email", "outra@example.com"],
    ["userId", "00000000-0000-4000-8000-000000000000"],
  ])("corpo com %s: 400 e NADA muda no banco", async (key, value) => {
    const { user, headers } = await client();
    const before = guarded(await row(user.id));
    const res = await post(headers, { ...valid, [key]: value });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "VALIDATION_FAILED" });
    expect(guarded(await row(user.id))).toEqual(before);
  });

  it("acceptTerms false: 400", async () => {
    const { headers } = await client();
    expect((await post(headers, { ...valid, acceptTerms: false })).status).toBe(400);
  });

  it("nome com 81 caracteres: 400 com o campo name", async () => {
    const { headers } = await client();
    const res = await post(headers, { ...valid, name: "A".repeat(81) });
    expect(res.status).toBe(400);
    expect((await res.json()).errors).toEqual([expect.objectContaining({ field: "name" })]);
  });

  it("telefone inválido: 400 com o campo phone e nada gravado", async () => {
    const { user, headers } = await client();
    const res = await post(headers, { ...valid, phone: "(00) 91234-5678" });
    expect(res.status).toBe(400);
    expect((await res.json()).errors).toEqual([expect.objectContaining({ field: "phone" })]);
    expect((await row(user.id)).phoneE164).toBeNull();
  });

  it("11ª chamada em 1 hora: 429 com Retry-After", async () => {
    const { headers } = await client();
    for (let i = 0; i < 10; i++) expect((await post(headers, valid)).status).toBe(200);
    const res = await post(headers, valid);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("sem sessão: 401", async () => {
    expect((await post(null, valid)).status).toBe(401);
    expect((await me(null)).status).toBe(401);
  });

  it("usuário bloqueado: 403", async () => {
    const { user, headers } = await client();
    await db.update(s.user).set({ status: "BLOCKED" }).where(eq(s.user.id, user.id));
    const res = await post(headers, valid);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "ACCOUNT_BLOCKED" });
  });

  it("origem de outro site: 403 CSRF, nada muda", async () => {
    const { user, headers } = await client();
    const h = new Headers(headers);
    const request = req("POST", "/api/v1/me/profile", h, valid);
    request.headers.set("origin", "https://evil.example");
    const res = await POST(request);
    expect(res.status).toBe(403);
    expect((await row(user.id)).phoneE164).toBeNull();
  });

  it("administrador não usa a rota de cliente: 403", async () => {
    const { headers } = await client({ role: "ADMIN", email: "adm@example.com" });
    expect((await post(headers, valid)).status).toBe(403);
  });
});
