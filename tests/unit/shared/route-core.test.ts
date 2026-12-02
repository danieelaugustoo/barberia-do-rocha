import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DomainError, type ErrorCode } from "@/shared/errors";
import { createRouteFactory, type RouteDeps } from "@/shared/http/route-core";
import type { AuthedSession } from "@/modules/auth";
import { manualClock } from "../../helpers/fake-redis";

const APP = "https://app.example.com";
const IP = "203.0.113.7";
const session = (over: Partial<AuthedSession> = {}): AuthedSession => ({
  sessionId: "s1",
  userId: "u1",
  email: "cliente@example.com",
  name: "Cliente",
  role: "CLIENT",
  profileComplete: true,
  fresh: true,
  enrolled: true,
  ...over,
});

function setup(over: Partial<RouteDeps> = {}) {
  const logs: { level: string; obj: Record<string, unknown> }[] = [];
  const calls: string[] = [];
  const deps: RouteDeps = {
    requireSession: vi.fn(async () => {
      calls.push("session");
      return session();
    }),
    limiter: {
      check: vi.fn(async () => {
        calls.push("limiter");
        return { allowed: true } as const;
      }),
    },
    clock: manualClock("2027-01-15T15:00:00Z"),
    logger: {
      info: (obj) => logs.push({ level: "info", obj }),
      warn: (obj) => logs.push({ level: "warn", obj }),
      error: (obj) => logs.push({ level: "error", obj }),
    },
    appOrigin: APP,
    newRequestId: () => "req-1",
    ...over,
  };
  return { deps, logs, calls, withRoute: createRouteFactory(deps) };
}

const req = (
  init: { method?: string; headers?: Record<string, string>; body?: string; url?: string } = {},
) =>
  new Request(init.url ?? "https://app.example.com/api/v1/x", {
    method: init.method ?? "POST",
    headers: {
      origin: APP,
      "content-type": "application/json",
      "x-nf-client-connection-ip": IP,
      ...init.headers,
    },
    body: init.body,
  });
type Problem = { code: string; detail: string; errors: { field: string; message: string }[] };
const json = async (res: Response) => res.json() as Promise<Problem>;
const BodySchema = z.strictObject({ name: z.string().min(2), age: z.number().optional() });

describe("1 e 2: origem (CSRF) antes de qualquer outra coisa", () => {
  it("mutação sem Origin e sem Sec-Fetch-Site é recusada, e a sessão nem é consultada", async () => {
    const { withRoute, deps } = setup();
    const route = withRoute({ route: "/api/v1/x", auth: "client" }, async () => ({ ok: true }));
    const r = new Request("https://app.example.com/api/v1/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    const res = await route(r);
    expect(res.status).toBe(403);
    expect((await json(res)).code).toBe("CSRF_REJECTED");
    expect(deps.requireSession).not.toHaveBeenCalled();
  });

  it("Origin de outro site é recusada; Origin igual passa", async () => {
    const { withRoute } = setup();
    const route = withRoute({ route: "/api/v1/x", auth: "client" }, async () => ({ ok: true }));
    expect(
      (await route(req({ headers: { origin: "https://evil.example.com" }, body: "{}" }))).status,
    ).toBe(403);
    expect((await route(req({ body: "{}" }))).status).toBe(200);
  });

  it("sem Origin, Sec-Fetch-Site same-origin passa e cross-site é recusado", async () => {
    const { withRoute } = setup();
    const route = withRoute({ route: "/api/v1/x", auth: "client" }, async () => ({ ok: true }));
    const noOrigin = (site: string) => {
      const r = new Request("https://app.example.com/api/v1/x", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": site },
        body: "{}",
      });
      return route(r);
    };
    expect((await noOrigin("same-origin")).status).toBe(200);
    expect((await noOrigin("cross-site")).status).toBe(403);
  });

  it("GET não exige Origin", async () => {
    const { withRoute } = setup();
    const route = withRoute({ route: "/api/v1/x", auth: "client" }, async () => ({ ok: true }));
    const r = new Request("https://app.example.com/api/v1/x", { method: "GET" });
    expect((await route(r)).status).toBe(200);
  });
});

describe("3: corpo", () => {
  it("corpo que não é JSON → 415; corpo de 17 KB → 413; JSON quebrado → 400", async () => {
    const { withRoute } = setup();
    const route = withRoute({ route: "/api/v1/x", auth: "public", body: BodySchema }, async () => ({
      ok: true,
    }));
    expect(
      (await route(req({ headers: { "content-type": "text/plain" }, body: "oi" }))).status,
    ).toBe(415);
    const big = JSON.stringify({ name: "x".repeat(17 * 1024) });
    expect((await route(req({ body: big }))).status).toBe(413);
    const broken = await route(req({ body: "{nao json" }));
    expect(broken.status).toBe(400);
    expect((await json(broken)).code).toBe("VALIDATION_FAILED");
  });

  it("mutação sem corpo e sem schema de corpo passa", async () => {
    const { withRoute } = setup();
    const route = withRoute({ route: "/api/v1/x", auth: "client" }, async () => ({ ok: true }));
    expect((await route(req({ headers: { "content-type": "" } }))).status).toBe(200);
  });
});

describe("4 e 5: sessão, papel e step-up (decididos por requireSession; o pipeline só mapeia)", () => {
  it.each([
    ["client", ["CLIENT"]],
    ["barber", ["BARBER", "ADMIN"]],
    ["admin", ["ADMIN"]],
  ] as const)("auth %s → roles %j", async (auth, roles) => {
    const { withRoute, deps } = setup();
    await withRoute(
      { route: "/r", auth, allowIncompleteProfile: true, allowUnenrolledStaff: true, stepUp: true },
      async () => ({}),
    )(req({ body: "{}" }));
    expect(deps.requireSession).toHaveBeenCalledWith(expect.any(Headers), {
      roles,
      allowIncompleteProfile: true,
      allowUnenrolledStaff: true,
      fresh: true,
    });
  });

  it("rota pública não consulta sessão e o handler recebe session null", async () => {
    const { withRoute, deps } = setup();
    let seen: AuthedSession | null | undefined;
    await withRoute({ route: "/r", auth: "public" }, async ({ session }) => {
      seen = session;
      return {};
    })(req({ body: "{}" }));
    expect(deps.requireSession).not.toHaveBeenCalled();
    expect(seen).toBeNull();
  });

  it.each([
    ["UNAUTHENTICATED", 401],
    ["FORBIDDEN", 403],
    ["ACCOUNT_BLOCKED", 403],
    ["PROFILE_INCOMPLETE", 403],
    ["ENROLLMENT_REQUIRED", 403],
    ["STEP_UP_REQUIRED", 403],
  ] as const)("%s → %i", async (code, status) => {
    const { withRoute } = setup({
      requireSession: vi.fn(async () => {
        throw new DomainError(code as ErrorCode);
      }),
    });
    const res = await withRoute({ route: "/r", auth: "client" }, async () => ({}))(
      req({ body: "{}" }),
    );
    expect(res.status).toBe(status);
    expect((await json(res)).code).toBe(code);
  });
});

describe("6: limite de tentativas", () => {
  it("consulta a política da rota com o usuário e o IP, e a política global por IP", async () => {
    const { withRoute, deps } = setup();
    await withRoute({ route: "/r", auth: "client", rateLimit: "booking" }, async () => ({}))(
      req({ body: "{}" }),
    );
    expect(deps.limiter.check).toHaveBeenCalledWith("booking", { user: "u1", ip: IP });
    expect(deps.limiter.check).toHaveBeenCalledWith("global", { ip: IP });
  });

  it("negado → 429 com Retry-After e texto com o tempo", async () => {
    const { withRoute } = setup({
      limiter: {
        check: vi.fn(
          async () => ({ allowed: false, reason: "LIMITED", retryAfterSeconds: 90 }) as const,
        ),
      },
    });
    const res = await withRoute(
      { route: "/r", auth: "client", rateLimit: "booking" },
      async () => ({}),
    )(req({ body: "{}" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("90");
    expect((await json(res)).detail).toContain("2 minutos");
  });

  it("limitador indisponível → 503", async () => {
    const { withRoute } = setup({
      limiter: { check: vi.fn(async () => ({ allowed: false, reason: "UNAVAILABLE" }) as const) },
    });
    const res = await withRoute(
      { route: "/r", auth: "client", rateLimit: "booking" },
      async () => ({}),
    )(req({ body: "{}" }));
    expect(res.status).toBe(503);
    expect((await json(res)).code).toBe("SERVICE_UNAVAILABLE");
  });

  it("o limite vem antes da validação: corpo inválido de quem estourou o limite recebe 429, não 400", async () => {
    const { withRoute } = setup({
      limiter: {
        check: vi.fn(
          async () => ({ allowed: false, reason: "LIMITED", retryAfterSeconds: 5 }) as const,
        ),
      },
    });
    const res = await withRoute(
      { route: "/r", auth: "client", rateLimit: "profile", body: BodySchema },
      async () => ({}),
    )(req({ body: JSON.stringify({ role: "ADMIN" }) }));
    expect(res.status).toBe(429);
  });
});

describe("7: validação (Zod estrito)", () => {
  it("campo extra → 400 apontando o campo, em pt-BR; o handler não roda", async () => {
    const { withRoute } = setup();
    const handler = vi.fn(async () => ({}));
    const res = await withRoute(
      { route: "/r", auth: "client", body: BodySchema },
      handler,
    )(req({ body: JSON.stringify({ name: "Ana", role: "ADMIN" }) }));
    expect(res.status).toBe(400);
    const body = await json(res);
    expect(body.errors).toEqual([{ field: "role", message: "Campo não permitido" }]);
    expect(handler).not.toHaveBeenCalled();
  });

  it("valor inválido → mensagem em português por campo; query inválida também é 400", async () => {
    const { withRoute } = setup();
    const route = withRoute(
      {
        route: "/r",
        auth: "client",
        body: BodySchema,
        query: z.strictObject({ page: z.coerce.number().int().min(1) }),
      },
      async () => ({}),
    );
    const bad = await route(
      req({ body: JSON.stringify({ name: "A" }), url: "https://app.example.com/api/v1/x?page=1" }),
    );
    const body = await json(bad);
    expect(body.errors[0]).toMatchObject({ field: "name" });
    expect(body.errors[0]?.message).not.toMatch(/Invalid|Too small/);
    const badQuery = await route(
      req({
        body: JSON.stringify({ name: "Ana" }),
        url: "https://app.example.com/api/v1/x?page=0",
      }),
    );
    expect((await json(badQuery)).errors[0]?.field).toBe("page");
  });

  it("entrada válida chega tipada ao handler com requestId e IP", async () => {
    const { withRoute } = setup();
    let got: { body: unknown; ctx: { requestId: string; ip: string | null } } | undefined;
    const res = await withRoute({ route: "/r", auth: "client", body: BodySchema }, async (a) => {
      got = a;
      return { ok: true };
    })(req({ body: JSON.stringify({ name: "Ana" }) }));
    expect(res.status).toBe(200);
    expect(got?.body).toEqual({ name: "Ana" });
    expect(got?.ctx).toMatchObject({ requestId: "req-1", ip: IP });
  });
});

describe("8 e 9: resultado e erros", () => {
  it("DomainError vira problema do catálogo; erro inesperado vira 500 genérico sem vazar nada", async () => {
    const { withRoute, logs } = setup();
    const domain = await withRoute({ route: "/r", auth: "client" }, async () => {
      throw new DomainError("SLOT_TAKEN");
    })(req({ body: "{}" }));
    expect(domain.status).toBe(409);
    expect((await json(domain)).detail).toBe(
      "Esse horário acabou de ser reservado. Escolha outro.",
    );

    const boom = await withRoute({ route: "/r", auth: "client" }, async () => {
      throw new Error("segredo: SELECT * FROM user");
    })(req({ body: "{}" }));
    expect(boom.status).toBe(500);
    const text = JSON.stringify(await json(boom));
    expect(text).not.toContain("segredo");
    expect(text).toContain("req-1");
    expect(logs.some((l) => l.level === "error")).toBe(true);
  });

  it("o log do erro inesperado não leva a mensagem nem os parâmetros da consulta (pilha só com linhas 'at')", async () => {
    const { withRoute, logs } = setup();
    const error = Object.assign(
      new Error("Failed query: insert into user\nparams: ana@example.com,+5511912345678"),
      { cause: { code: "23505" } },
    );
    await withRoute({ route: "/r", auth: "client" }, async () => {
      throw error;
    })(req({ body: "{}" }));
    const entry = logs.find((l) => l.level === "error");
    const text = JSON.stringify(entry);
    expect(text).not.toContain("ana@example.com");
    expect(text).not.toContain("5511912345678");
    expect(text).not.toContain("params:");
    expect(entry?.obj.errorCode).toBe("23505");
    for (const f of entry?.obj.frames as string[]) expect(f.trim().startsWith("at ")).toBe(true);
  });

  it("handler pode devolver uma Response pronta", async () => {
    const { withRoute } = setup();
    const res = await withRoute(
      { route: "/r", auth: "client" },
      async () => new Response(null, { status: 204 }),
    )(req({ body: "{}" }));
    expect(res.status).toBe(204);
  });
});

describe("10 e 11: log de acesso e cabeçalhos", () => {
  it("toda resposta tem X-Request-Id e Cache-Control: no-store, inclusive as de erro", async () => {
    const { withRoute } = setup();
    const route = withRoute({ route: "/r", auth: "client" }, async () => ({}));
    for (const res of [
      await route(req({ body: "{}" })),
      await route(req({ headers: { origin: "https://evil.example.com" }, body: "{}" })),
    ]) {
      expect(res.headers.get("x-request-id")).toBe("req-1");
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("o log traz método, rota como template, status, latência, requestId e userId; nada de dado pessoal", async () => {
    const { withRoute, logs } = setup();
    await withRoute(
      { route: "/api/v1/appointments/:id", auth: "client", body: BodySchema },
      async () => ({}),
    )(
      req({
        url: "https://app.example.com/api/v1/appointments/0190-abc",
        headers: { cookie: "sessao=abc" },
        body: JSON.stringify({ name: "Ana" }),
      }),
    );
    const access = logs.find((l) => l.level === "info")!.obj;
    expect(access).toMatchObject({
      method: "POST",
      route: "/api/v1/appointments/:id",
      status: 200,
      requestId: "req-1",
      userId: "u1",
    });
    expect(typeof access.latencyMs).toBe("number");
    const text = JSON.stringify(access);
    for (const leak of ["0190-abc", "cliente@example.com", "sessao=abc", "Ana"])
      expect(text).not.toContain(leak);
  });
});

describe("ordem dos passos (04, 4.1)", () => {
  it("origem → sessão → limite → handler", async () => {
    const { withRoute, calls } = setup();
    await withRoute({ route: "/r", auth: "client", rateLimit: "booking" }, async () => {
      calls.push("handler");
      return {};
    })(req({ body: "{}" }));
    expect(calls).toEqual(["session", "limiter", "limiter", "handler"]); // política da rota + global
  });
});

describe("limite: ordem e configuração", () => {
  it("o global (por IP) vem primeiro e, se nega, o limite da rota nem é consultado", async () => {
    const seen: string[] = [];
    const { withRoute } = setup({
      limiter: {
        check: vi.fn(async (policy: string) => {
          seen.push(policy);
          return policy === "global"
            ? ({ allowed: false, reason: "LIMITED", retryAfterSeconds: 30 } as const)
            : ({ allowed: true } as const);
        }),
      },
    });
    const res = await withRoute(
      { route: "/r", auth: "client", rateLimit: "profile" },
      async () => ({}),
    )(req({ body: "{}" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("30");
    expect(seen).toEqual(["global"]);
  });

  it("política por usuário em rota pública é erro de configuração (não falha aberta em silêncio)", () => {
    const { withRoute } = setup();
    expect(() =>
      withRoute({ route: "/r", auth: "public", rateLimit: "profile" }, async () => ({})),
    ).toThrow(/rateLimit/);
  });
});
