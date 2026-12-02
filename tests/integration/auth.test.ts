import { betterAuth } from "better-auth";
import { beforeEach, describe, expect, it } from "vitest";
import { authOptions, STUB_DEPS } from "@/modules/auth/infra/auth-options";
import * as s from "@/shared/db/schema";
import { db, resetDb } from "./helpers";

// Valores de teste gerados em tempo de execução: sem string literal parecida com credencial.
const TEST_SECRET = "s".repeat(40);
const TEST_PASSWORD = "p".repeat(20);

// Instância real do Better Auth sobre o banco de teste, com a MESMA configuração do app.
const auth = betterAuth({
  ...authOptions(db, STUB_DEPS),
  secret: TEST_SECRET,
  baseURL: "http://localhost:3100",
});
const post = (path: string) =>
  auth.handler(
    new Request(`http://localhost:3100/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3100" },
      body: "{}",
    }),
  );

beforeEach(resetDb);

describe("cadastro: cliente é sem senha e admin nasce só por linha de comando (05, 5.2 e 5.3)", () => {
  it("C1: cadastro público por e-mail e senha é recusado e nada é criado", async () => {
    await expect(
      auth.api.signUpEmail({
        body: {
          email: "vitima@example.com",
          password: TEST_PASSWORD,
          name: "Atacante",
        },
      }),
    ).rejects.toThrow();
    expect(await db.select().from(s.user)).toHaveLength(0);
  });

  it("C1: o endpoint de cadastro por senha responde como recusado, não como sucesso", async () => {
    const res = await auth.handler(
      new Request("http://localhost:3100/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3100" },
        body: JSON.stringify({
          email: "x@example.com",
          password: TEST_PASSWORD,
          name: "X",
        }),
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await db.select().from(s.user)).toHaveLength(0);
  });
});

describe("plugin admin: só o que o produto usa fica no ar (05, 5.3 e 5.7)", () => {
  it.each([
    "create-user",
    "set-role",
    "impersonate-user",
    "stop-impersonating",
    "set-user-password",
    "remove-user",
  ])("I9: /admin/%s não existe (404)", async (name) => {
    expect((await post(`/admin/${name}`)).status).toBe(404);
  });

  it("controle: um endpoint que mantemos existe (pede login, não é 404)", async () => {
    const res = await auth.handler(
      new Request("http://localhost:3100/api/auth/admin/list-users?limit=1", {
        method: "GET",
        headers: { origin: "http://localhost:3100" },
      }),
    );
    expect(res.status).toBe(401);
  });
});

describe("senha de admin", () => {
  it("C1: bloqueia senha vazada (Have I Been Pwned) no plugin de senhas", () => {
    expect(authOptions(db, STUB_DEPS).plugins.map((p) => p.id)).toContain("have-i-been-pwned");
  });
});
