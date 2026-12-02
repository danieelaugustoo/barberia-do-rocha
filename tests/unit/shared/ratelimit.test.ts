import { describe, expect, it, vi } from "vitest";
import {
  MemoryRedis,
  POLICIES,
  RateLimiter,
  UpstashRedisAdapter,
  type RedisLike,
} from "@/shared/ratelimit";
import { manualClock } from "../../helpers/fake-redis";

const SECRET = "h".repeat(32);
const START = "2027-01-15T15:00:00Z";
function make(opts: { redis?: RedisLike; onError?: (e: unknown, p: string) => void } = {}) {
  const clock = manualClock(START);
  const redis = new MemoryRedis(clock);
  const limiter = new RateLimiter({
    redis: opts.redis ?? redis,
    clock,
    hmacSecret: SECRET,
    onError: opts.onError,
  });
  return { clock, redis, limiter };
}
const email = (e: string, ip = "203.0.113.7") => ({ email: e, ip });
const limited = (d: Awaited<ReturnType<RateLimiter["check"]>>) =>
  d.allowed === false && d.reason === "LIMITED" ? d.retryAfterSeconds : null;

describe("tabela de políticas (05, 5.5)", () => {
  it("só os caminhos de login falham fechados", () => {
    const closed = Object.entries(POLICIES)
      .filter(([, p]) => p.failClosed)
      .map(([n]) => n)
      .sort();
    expect(closed).toEqual(["admin-login", "admin-second-factor", "otp-request", "otp-verify"]);
  });
  it("valores da especificação", () => {
    expect(POLICIES["otp-request"].rules).toEqual([
      { by: "email", limit: 3, windowSeconds: 900, progressive: false },
      { by: "ip", limit: 10, windowSeconds: 3600, progressive: false },
    ]);
    // Por e-mail+IP (não só por e-mail): um anônimo não esgota o balde da vítima de outro IP.
    expect(POLICIES["otp-verify"].rules).toEqual([
      { by: "email-ip", limit: 10, windowSeconds: 3600, progressive: false },
      { by: "ip", limit: 30, windowSeconds: 3600, progressive: false },
    ]);
    expect(POLICIES["admin-login"].rules).toEqual([
      { by: "account", limit: 5, windowSeconds: 900, progressive: true },
      { by: "ip", limit: 5, windowSeconds: 900, progressive: true },
    ]);
    expect(POLICIES["admin-second-factor"].rules).toEqual([
      { by: "ip", limit: 10, windowSeconds: 900, progressive: true },
    ]);
    expect(POLICIES.booking.rules).toEqual([
      { by: "user", limit: 10, windowSeconds: 3600, progressive: false },
    ]);
    expect(POLICIES.sensitive.rules).toEqual([
      { by: "user", limit: 3, windowSeconds: 86400, progressive: false },
    ]);
    expect(POLICIES.read.rules).toEqual([
      { by: "user", limit: 120, windowSeconds: 60, progressive: false },
    ]);
    expect(POLICIES.global.rules).toEqual([
      { by: "ip", limit: 100, windowSeconds: 60, progressive: false },
    ]);
  });
});

describe("RateLimiter.check", () => {
  it("otp-verify: o balde é de e-mail+IP; outro IP (e variação de caixa do e-mail) tem o seu", async () => {
    const { limiter } = make();
    for (let i = 0; i < 10; i++)
      expect((await limiter.check("otp-verify", email("v@x.com", "198.51.100.1"))).allowed).toBe(
        true,
      );
    expect(
      limited(await limiter.check("otp-verify", email("V@X.com", "198.51.100.1"))),
    ).toBeGreaterThan(0);
    // O mesmo e-mail, de outro IP, não é afetado pelo que o primeiro IP gastou.
    expect((await limiter.check("otp-verify", email("v@x.com", "198.51.100.2"))).allowed).toBe(
      true,
    );
  });

  it("otp-verify sem e-mail é erro de configuração: falha fechada (503 no login)", async () => {
    const errors: unknown[] = [];
    const { limiter } = make({ onError: (e) => errors.push(e) });
    expect(await limiter.check("otp-verify", { ip: "203.0.113.7" })).toEqual({
      allowed: false,
      reason: "UNAVAILABLE",
    });
    expect(String(errors[0])).toMatch(/email/);
  });

  it("otp-request: 3 por e-mail passam, a 4ª é limitada, e o Retry-After diz a verdade", async () => {
    const { limiter, clock } = make();
    for (let i = 0; i < 3; i++)
      expect((await limiter.check("otp-request", email("a@x.com"))).allowed).toBe(true);
    const wait = limited(await limiter.check("otp-request", email("a@x.com")));
    expect(wait).toBeGreaterThan(0);
    clock.advance(wait! - 30);
    expect((await limiter.check("otp-request", email("a@x.com"))).allowed).toBe(false); // ainda cedo
  });

  it("depois de exatamente o Retry-After, libera", async () => {
    const { limiter, clock } = make();
    for (let i = 0; i < 3; i++) await limiter.check("otp-request", email("a@x.com"));
    const wait = limited(await limiter.check("otp-request", email("a@x.com")));
    clock.advance(wait!);
    expect((await limiter.check("otp-request", email("a@x.com"))).allowed).toBe(true);
  });

  it("o limite por IP é independente do por e-mail", async () => {
    const { limiter } = make();
    for (let i = 0; i < 10; i++)
      expect((await limiter.check("otp-request", email(`u${i}@x.com`))).allowed).toBe(true);
    expect(limited(await limiter.check("otp-request", email("u11@x.com")))).not.toBeNull();
    expect((await limiter.check("otp-request", email("u12@x.com", "198.51.100.9"))).allowed).toBe(
      true,
    ); // outro IP
  });

  it("Review Focus 1: variações do mesmo e-mail dividem o mesmo balde", async () => {
    const { limiter } = make();
    const variants = ["Vitima@Example.com", " vitima@example.com ", "ｖitima@example.com"];
    for (const v of variants)
      expect((await limiter.check("otp-request", email(v, "10.0.0.1"))).allowed).toBe(true);
    expect(
      limited(await limiter.check("otp-request", email("VITIMA@EXAMPLE.COM", "10.0.0.2"))),
    ).not.toBeNull();
  });

  it("admin-login: 5 passam, a 6ª é limitada e a trava é respeitada sem regravar contadores", async () => {
    const { limiter, clock } = make();
    const ids = { account: "admin@x.com", ip: "203.0.113.7" };
    for (let i = 0; i < 5; i++)
      expect((await limiter.check("admin-login", ids)).allowed).toBe(true);
    const first = limited(await limiter.check("admin-login", ids));
    expect(first).toBeGreaterThanOrEqual(60);
    clock.advance(10);
    expect(limited(await limiter.check("admin-login", ids))).toBe(first! - 10); // trava decrescente
  });

  it("admin-login: cada nova violação exige espera mínima maior (60, 120, 240... até o teto de 3600 s)", async () => {
    const { limiter, clock } = make();
    const ids = { account: "admin@x.com", ip: "203.0.113.7" };
    for (let i = 0; i < 5; i++) await limiter.check("admin-login", ids);
    for (let strike = 1; strike <= 8; strike++) {
      let wait: number | null = null;
      while (wait === null) wait = limited(await limiter.check("admin-login", ids));
      expect(wait).toBeGreaterThanOrEqual(Math.min(60 * 2 ** (strike - 1), 3600));
      expect(wait).toBeLessThanOrEqual(3600);
      clock.advance(wait);
    }
  });

  it("global com IP ausente usa um balde compartilhado, sem virar IP livre", async () => {
    const { limiter } = make();
    for (let i = 0; i < 100; i++)
      expect((await limiter.check("global", { ip: null })).allowed).toBe(true);
    expect(limited(await limiter.check("global", { ip: null }))).not.toBeNull();
    expect((await limiter.check("global", { ip: "203.0.113.7" })).allowed).toBe(true);
  });

  it("nenhuma chave do Redis contém e-mail ou IP", async () => {
    const { limiter, redis } = make();
    await limiter.check("otp-request", email("vitima@example.com", "203.0.113.7"));
    const keys = redis.keys();
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) {
      expect(k).toMatch(/^rl:/);
      expect(k).not.toMatch(/vitima|example|203\.0\.113/);
    }
  });

  it("Review Focus 2: Redis fora do ar — login falha fechado, o resto libera e avisa", async () => {
    const broken: RedisLike = {
      incr: vi.fn().mockRejectedValue(new Error("redis fora")),
      expire: vi.fn().mockRejectedValue(new Error("redis fora")),
      ttl: vi.fn().mockRejectedValue(new Error("redis fora")),
      get: vi.fn().mockRejectedValue(new Error("redis fora")),
      set: vi.fn().mockRejectedValue(new Error("redis fora")),
    };
    const onError = vi.fn();
    const { limiter } = make({ redis: broken, onError });
    expect(await limiter.check("otp-request", email("a@x.com"))).toEqual({
      allowed: false,
      reason: "UNAVAILABLE",
    });
    expect(await limiter.check("admin-login", { account: "a@x.com", ip: "1.1.1.1" })).toEqual({
      allowed: false,
      reason: "UNAVAILABLE",
    });
    expect(await limiter.check("booking", { user: "u1", ip: "1.1.1.1" })).toEqual({
      allowed: true,
    });
    expect(onError).toHaveBeenCalledTimes(3);
  });

  it("id obrigatório ausente é erro de programação: não vira 'sem limite' em silêncio", async () => {
    const onError = vi.fn();
    const { limiter } = make({ onError });
    expect(await limiter.check("otp-request", { ip: "1.1.1.1" })).toEqual({
      allowed: false,
      reason: "UNAVAILABLE",
    });
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe("RateLimiter.consumeDaily (teto diário de códigos)", () => {
  it("40 passam e a 41ª é negada", async () => {
    const { limiter } = make();
    for (let i = 0; i < 40; i++) expect((await limiter.consumeDaily("otp", 40)).allowed).toBe(true);
    expect(await limiter.consumeDaily("otp", 40)).toMatchObject({ allowed: false });
  });
  it("o dia vira à meia-noite de São Paulo, não à de UTC", async () => {
    const { limiter, clock } = make();
    clock.set("2027-01-16T02:59:59Z"); // ainda 15/01 local
    for (let i = 0; i < 2; i++) await limiter.consumeDaily("otp", 2);
    expect((await limiter.consumeDaily("otp", 2)).allowed).toBe(false);
    clock.set("2027-01-16T03:00:00Z"); // 16/01 local: contador novo
    expect((await limiter.consumeDaily("otp", 2)).allowed).toBe(true);
  });
});

describe("RateLimiter.peekDaily (olhar o teto sem gastar)", () => {
  it("não consome e acusa esgotado só quando o teto foi atingido", async () => {
    const { limiter } = make();
    expect(await limiter.peekDaily("otp", 2)).toEqual({ exhausted: false, used: 0 });
    await limiter.consumeDaily("otp", 2);
    expect(await limiter.peekDaily("otp", 2)).toEqual({ exhausted: false, used: 1 });
    await limiter.consumeDaily("otp", 2);
    expect(await limiter.peekDaily("otp", 2)).toEqual({ exhausted: true, used: 2 });
    expect(await limiter.peekDaily("otp", 2)).toEqual({ exhausted: true, used: 2 });
  });
});

describe("MemoryRedis e UpstashRedisAdapter", () => {
  it("expira por relógio e responde ttl como o Redis (-2 ausente, -1 sem expiração)", async () => {
    const clock = manualClock(START);
    const r = new MemoryRedis(clock);
    expect(await r.ttl("k")).toBe(-2);
    expect(await r.incr("k")).toBe(1);
    expect(await r.ttl("k")).toBe(-1);
    await r.expire("k", 10);
    expect(await r.ttl("k")).toBe(10);
    clock.advance(4);
    expect(await r.ttl("k")).toBe(6);
    clock.advance(6);
    expect(await r.get("k")).toBeNull();
    await r.set("s", 5, { ex: 3 });
    expect(await r.get("s")).toBe(5);
    clock.advance(3);
    expect(await r.get("s")).toBeNull();
  });
  it("o adaptador só delega ao cliente do Upstash", async () => {
    const client = {
      incr: vi.fn().mockResolvedValue(2),
      expire: vi.fn().mockResolvedValue(1),
      ttl: vi.fn().mockResolvedValue(9),
      get: vi.fn().mockResolvedValue(7),
      set: vi.fn().mockResolvedValue("OK"),
    };
    const a = new UpstashRedisAdapter(client);
    expect(await a.incr("k")).toBe(2);
    await a.expire("k", 5);
    expect(client.expire).toHaveBeenCalledWith("k", 5);
    expect(await a.ttl("k")).toBe(9);
    expect(await a.get("k")).toBe(7);
    await a.set("k", 1, { ex: 3 });
    expect(client.set).toHaveBeenCalledWith("k", 1, { ex: 3 });
  });
});
