import { describe, expect, it } from "vitest";
import { assertCreateAllowed, parseCreateArgs } from "../../../scripts/admin-create-lib";

describe("parseCreateArgs", () => {
  it("aceita e-mail, nome e papel válidos", () => {
    expect(
      parseCreateArgs(["--email", "Rocha@Example.com", "--name", "André Rocha", "--role", "ADMIN"]),
    ).toEqual({ email: "Rocha@Example.com", name: "André Rocha", role: "ADMIN" });
    expect(
      parseCreateArgs(["--email", "b@example.com", "--name", "B B", "--role", "BARBER"]).role,
    ).toBe("BARBER");
  });

  it.each([
    ["papel CLIENT", ["--email", "a@example.com", "--name", "A B", "--role", "CLIENT"]],
    ["papel inválido", ["--email", "a@example.com", "--name", "A B", "--role", "root"]],
    ["sem papel", ["--email", "a@example.com", "--name", "A B"]],
    ["e-mail inválido", ["--email", "nao-e-email", "--name", "A B", "--role", "ADMIN"]],
    ["sem nome", ["--email", "a@example.com", "--role", "ADMIN"]],
    ["nome curto demais", ["--email", "a@example.com", "--name", "A", "--role", "ADMIN"]],
    [
      "argumento desconhecido",
      ["--email", "a@example.com", "--name", "A B", "--role", "ADMIN", "--senha", "x"],
    ],
  ])("recusa: %s", (_nome, argv) => {
    expect(() => parseCreateArgs(argv)).toThrow();
  });

  it("a mensagem de erro não repete o valor recebido", () => {
    try {
      parseCreateArgs(["--email", "segredo@example.com", "--name", "A B", "--role", "CLIENT"]);
    } catch (e) {
      expect((e as Error).message).not.toContain("segredo@example.com");
    }
  });
});

describe("assertCreateAllowed", () => {
  const local = "postgres://postgres@127.0.0.1:54329/barbearia_test";
  const remote = "postgres://app:pw@ep-x.neon.tech/db";

  it("banco local, fora de produção: permitido", () => {
    expect(() =>
      assertCreateAllowed({ databaseUrl: local, nodeEnv: "development", allow: undefined }),
    ).not.toThrow();
    expect(() =>
      assertCreateAllowed({
        databaseUrl: "postgres://u@localhost/x",
        nodeEnv: undefined,
        allow: undefined,
      }),
    ).not.toThrow();
  });

  it("banco não local sem ALLOW_STAFF_CREATE: recusado", () => {
    expect(() =>
      assertCreateAllowed({ databaseUrl: remote, nodeEnv: "development", allow: undefined }),
    ).toThrow(/ALLOW_STAFF_CREATE/);
    expect(() =>
      assertCreateAllowed({ databaseUrl: remote, nodeEnv: "development", allow: "" }),
    ).toThrow(/ALLOW_STAFF_CREATE/);
  });

  it("NODE_ENV=production exige ALLOW_STAFF_CREATE mesmo em banco local", () => {
    expect(() =>
      assertCreateAllowed({ databaseUrl: local, nodeEnv: "production", allow: undefined }),
    ).toThrow(/ALLOW_STAFF_CREATE/);
  });

  it("com ALLOW_STAFF_CREATE definido, banco remoto e produção passam", () => {
    expect(() =>
      assertCreateAllowed({ databaseUrl: remote, nodeEnv: "production", allow: "yes" }),
    ).not.toThrow();
  });

  it("sem DATABASE_URL ou com URL inválida: recusado, sem imprimir a URL", () => {
    expect(() =>
      assertCreateAllowed({ databaseUrl: undefined, nodeEnv: "development", allow: "yes" }),
    ).toThrow(/DATABASE_URL/);
    try {
      assertCreateAllowed({
        databaseUrl: "isto-nao-e-url:senha@x",
        nodeEnv: "development",
        allow: "yes",
      });
    } catch (e) {
      expect((e as Error).message).not.toContain("senha@x");
    }
  });
});
