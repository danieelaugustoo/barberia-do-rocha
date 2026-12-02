import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { requireSession } from "@/modules/auth/application/require-session";
import { createSessionRepo } from "@/modules/auth/infra/session-repo";
import * as s from "@/shared/db/schema";
import { db, resetDb } from "../helpers";
import { APP_URL, createAuthKit, type AuthKit } from "../auth/kit";

/**
 * Matriz de permissões (05, 5.7) contra o `requireSession`/`withRoute`, e guarda da lista de
 * testes obrigatórios de 05, 5.13 que dependem só de autenticação: cada item aponta para o teste
 * que o cobre, e a suíte FALHA se o teste sumir ou for renomeado.
 */

let kit: AuthKit;
beforeEach(async () => {
  await resetDb();
  kit = await createAuthKit();
});
afterEach(() => kit.stop());

type Who = "visitante" | "CLIENT" | "BARBER" | "ADMIN";
type RouteKind = "public" | "client" | "barber" | "admin";

// Linha da matriz: quem pode usar cada tipo de rota. "—" = recusado (401 para visitante, 403 para logado).
const EXPECTED: Record<Who, Record<RouteKind, 200 | 401 | 403>> = {
  visitante: { public: 200, client: 401, barber: 401, admin: 401 },
  CLIENT: { public: 200, client: 200, barber: 403, admin: 403 },
  BARBER: { public: 200, client: 403, barber: 200, admin: 403 },
  ADMIN: { public: 200, client: 403, barber: 200, admin: 200 },
};

async function actor(who: Who): Promise<Headers> {
  if (who === "visitante") return new Headers();
  const id = crypto.randomUUID();
  await db.insert(s.user).values({
    id,
    name: `Pessoa ${who}`,
    email: `${who.toLowerCase()}@example.com`,
    emailVerified: true,
    role: who,
    profileCompletedAt: new Date(),
    twoFactorEnabled: who !== "CLIENT",
  });
  if (who !== "CLIENT")
    await db.insert(s.passkey).values({
      id: crypto.randomUUID(),
      userId: id,
      publicKey: "k",
      credentialID: crypto.randomUUID(),
      counter: 0,
      deviceType: "singleDevice",
      backedUp: false,
    });
  return kit.login(id);
}

const KINDS: RouteKind[] = ["public", "client", "barber", "admin"];
const CASES = (Object.keys(EXPECTED) as Who[]).flatMap((who) =>
  KINDS.map((kind) => [who, kind, EXPECTED[who][kind]] as const),
);

describe("matriz de permissões (05, 5.7): papel × tipo de rota", () => {
  it.each(CASES)("%s em rota %s → %i", async (who, kind, status) => {
    const headers = await actor(who);
    headers.set("x-nf-client-connection-ip", "203.0.113.70");
    const route = kit.container.withRoute({ route: `/matriz/${kind}`, auth: kind }, async () => ({
      ok: true,
    }));
    const res = await route(new Request(`${APP_URL}/matriz/${kind}`, { headers }));
    expect(res.status).toBe(status);
  });

  it("cliente e barbeiro nunca chegam a uma rota de admin (negar por padrão)", async () => {
    for (const who of ["CLIENT", "BARBER"] as const) {
      const headers = await actor(who);
      const route = kit.container.withRoute(
        { route: "/matriz/admin", auth: "admin" },
        async () => ({
          ok: true,
        }),
      );
      expect((await route(new Request(`${APP_URL}/matriz/admin`, { headers }))).status).toBe(403);
    }
  });
});

describe("itens da 5.13 sem teste em outro arquivo", () => {
  it("5.13: sessão depois do logout não funciona (a sessão some do banco e o cookie antigo não vale)", async () => {
    const [u] = await db
      .insert(s.user)
      .values({
        name: "c",
        email: "c@example.com",
        emailVerified: true,
        profileCompletedAt: new Date(),
      })
      .returning();
    const headers = await kit.login(u!.id);
    const deps = { auth: kit.auth, repo: createSessionRepo(db), clock: kit.clock };
    await requireSession(headers, {}, deps); // viva
    const out = await kit.post(
      "/sign-out",
      {},
      { ip: "203.0.113.71", cookie: headers.get("cookie") ?? "" },
    );
    expect(out.status).toBe(200);
    expect(await db.select().from(s.session).where(eq(s.session.userId, u!.id))).toHaveLength(0);
    await expect(requireSession(headers, {}, deps)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
  });

  it("5.13: código expirado é rejeitado (10 minutos; aqui 1 s para não esperar)", async () => {
    // A validade do código é contada pelo Better Auth com o relógio real (não pelo nosso relógio
    // injetado): por isso o teste usa validade curta e espera de verdade.
    const short = await createAuthKit({ otpExpiresIn: 1 });
    try {
      const email = "expira@example.com";
      const { code } = await short.requestCode(email, { ip: "203.0.113.72" });
      expect(code).toMatch(/^\d{6}$/);
      await new Promise((r) => setTimeout(r, 1600));
      const res = await short.post(
        "/sign-in/email-otp",
        { email, otp: code },
        { ip: "203.0.113.72" },
      );
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect((await res.json()).code).toBe("OTP_EXPIRED");
      expect(await db.select().from(s.session)).toHaveLength(0);
    } finally {
      await short.stop();
    }
  });
});

// Cada item da lista de 05, 5.13 que depende só de autenticação aponta para o teste que o cobre.
const CHECKLIST: { item: string; file: string; title: string }[] = [
  {
    item: "código errado 5 vezes é rejeitado",
    file: "tests/integration/auth/login.test.ts",
    title: "5 códigos errados invalidam o código",
  },
  {
    item: "código reutilizado é rejeitado",
    file: "tests/integration/auth/login.test.ts",
    title: "o código só vale uma vez",
  },
  {
    item: "código expirado é rejeitado",
    file: "tests/integration/security/matrix.test.ts",
    title: "5.13: código expirado é rejeitado",
  },
  {
    item: "os rate limits devolvem 429 (com Retry-After)",
    file: "tests/integration/auth/rate-limit.test.ts",
    title: "4º pedido por e-mail em 15 min: 429 com Retry-After",
  },
  {
    item: "campo extra no corpo (role, status, userId) é rejeitado",
    file: "tests/integration/clients/profile.test.ts",
    title: "corpo com %s: 400 e NADA muda no banco",
  },
  {
    item: "sessão depois do logout não funciona",
    file: "tests/integration/security/matrix.test.ts",
    title: "5.13: sessão depois do logout não funciona",
  },
  {
    item: "a resposta de pedir código é idêntica para e-mail cadastrado e não cadastrado",
    file: "tests/integration/auth/login.test.ts",
    title: "resposta de pedir código é idêntica para e-mail conhecido e desconhecido",
  },
  {
    item: "os headers de segurança estão presentes",
    file: "tests/unit/shared/headers.test.ts",
    title: "CSP com nonce e sem unsafe-inline em scripts",
  },
  {
    item: "os headers valem também em /api e 404 (E2E)",
    file: "tests/e2e/smoke.spec.ts",
    title: "I6: rotas /api (e 404) também recebem os headers de segurança",
  },
  {
    item: "cliente e barbeiro não acessam rotas de admin",
    file: "tests/integration/security/matrix.test.ts",
    title: "cliente e barbeiro nunca chegam a uma rota de admin",
  },
  {
    item: "bloqueio vale na próxima requisição (status relido a cada chamada)",
    file: "tests/integration/auth/require-session.test.ts",
    title: "bloqueado depois de logar: ACCOUNT_BLOCKED na chamada seguinte",
  },
  {
    item: "funcionário não inscrito não passa (ENROLLMENT_REQUIRED)",
    file: "tests/integration/auth/staff-routes.test.ts",
    title: "funcionário não inscrito: 403 ENROLLMENT_REQUIRED",
  },
  {
    item: "ação sensível pede sessão recente (STEP_UP_REQUIRED)",
    file: "tests/integration/auth/staff-routes.test.ts",
    title: "sessão com mais de 10 minutos: 403 STEP_UP_REQUIRED",
  },
  {
    item: "criar admin e trocar papel nunca por endpoint",
    file: "tests/integration/auth/staff-bootstrap.test.ts",
    title: "o papel nunca vem de um endpoint",
  },
  {
    item: "rotas de redefinição por código (tomada de conta) fechadas",
    file: "tests/integration/auth/login.test.ts",
    title: "caminho desligado %s responde 404",
  },
  {
    item: "funcionário não entra pelo código de e-mail (sem 2FA)",
    file: "tests/integration/auth/review-fixes.test.ts",
    title: "C1: funcionário não entra pelo código de e-mail",
  },
  {
    item: "anônimo não tranca a verificação do código de outra pessoa",
    file: "tests/integration/auth/review-fixes.test.ts",
    title: "I1: anônimo não tranca a verificação do código de outra pessoa",
  },
  {
    item: "senha sozinha não renova o frescor nem o teto de 8 h",
    file: "tests/integration/auth/review-fixes.test.ts",
    title: "I2: sessão fresca e teto de 8 h não se renovam só com a senha",
  },
  {
    item: "auditoria é append-only para o papel da aplicação",
    file: "tests/integration/audit/record-audit.test.ts",
    title: "app_runtime consegue gravar pela função e continua sem UPDATE/DELETE",
  },
  {
    item: "IDOR entre clientes (agendamento de outro cliente)",
    file: "docs/superpowers/plans/2026-12-01-roteiro.md",
    title: "3. Agendamento", // não há agendamento ainda: o teste nasce na fase 3
  },
];

describe("guarda da lista de testes obrigatórios (05, 5.13)", () => {
  it.each(CHECKLIST)("$item → $file", ({ file, title }) => {
    const source = readFileSync(file, "utf8");
    expect(source, `o teste "${title}" sumiu de ${file}`).toContain(title);
  });

  it("todo item aponta para um arquivo que existe, sem duplicar a descrição", () => {
    expect(new Set(CHECKLIST.map((c) => c.item)).size).toBe(CHECKLIST.length);
  });
});
