import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { betterAuth } from "better-auth";
import { testUtils } from "better-auth/plugins";
import { requireSession } from "@/modules/auth/application/require-session";
import { completeProfile } from "@/modules/clients";
import { createClientRepo } from "@/modules/clients/infra/client-repo";
import { createSessionRepo } from "@/modules/auth/infra/session-repo";
import { createRouteFactory } from "@/shared/http/route-core";
import { createAuthRouteHandler } from "@/modules/auth/application/auth-route";
import { createLoginCodeGate, createLoginCodeSender } from "@/modules/auth/application/login-code";
import { recordAudit } from "@/modules/audit";
import { createEmailStaffNotifier, createStaffEvents } from "@/modules/auth";
import { createDeviceRepo } from "@/modules/auth/infra/device-repo";
import { createIdentityLimiter } from "@/modules/auth/application/identity-limit";
import { authOptions } from "@/modules/auth/infra/auth-options";
import { FakeEmailSender } from "@/shared/email";
import { RateLimiter, type RedisLike } from "@/shared/ratelimit";
import { manualClock, MemoryRedis } from "../../helpers/fake-redis";
import * as s from "@/shared/db/schema";
import { db } from "../helpers";

// Valores de teste gerados em tempo de execução: sem string literal parecida com credencial.
export const TEST_SECRET = "s".repeat(40);
export const APP_URL = "http://localhost:3100";
export const GOOD_TOKEN = "good-token";
const HMAC = "h".repeat(40);

/** Servidor local que imita o siteverify do Turnstile: só GOOD_TOKEN passa. */
export async function startCaptchaStub(
  reply: { hostname?: string; action?: string } = {},
): Promise<{ url: string; server: Server; calls: () => number }> {
  let calls = 0;
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      calls += 1;
      const body = JSON.parse(raw || "{}") as { response?: string };
      const ok = body.response === GOOD_TOKEN;
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          success: ok,
          hostname: reply.hostname ?? "localhost",
          action: reply.action ?? "login",
        }),
      );
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/siteverify`, server, calls: () => calls };
}

export async function createAuthKit(
  opts: {
    redis?: RedisLike;
    production?: boolean;
    otpExpiresIn?: number;
    dailyCap?: number;
    captchaReply?: { hostname?: string; action?: string };
  } = {},
) {
  const captchaStub = await startCaptchaStub(opts.captchaReply);
  const clock = manualClock("2027-01-15T15:00:00Z");
  const redis = opts.redis ?? new MemoryRedis(clock);
  const emailSender = new FakeEmailSender();
  const limiter = new RateLimiter({ redis, clock, hmacSecret: HMAC });
  const logs: unknown[] = [];
  const logger = {
    info: (o: unknown) => void logs.push(o),
    warn: (o: unknown) => void logs.push(o),
    error: (o: unknown) => void logs.push(o),
  };
  const getDailyCap = async () => opts.dailyCap ?? 40;
  const sendLoginCode = createLoginCodeSender({ emailSender, limiter, getDailyCap, logger, clock });
  const loginCodeGate = createLoginCodeGate({ limiter, getDailyCap, clock });
  const staffEvents = createStaffEvents({
    devices: createDeviceRepo(db),
    notifier: createEmailStaffNotifier({ emailSender, appUrl: APP_URL }),
    audit: (entry) => recordAudit(db, entry, { hmacSecret: HMAC }),
    hmacSecret: HMAC,
    clock,
    logger,
  });
  const base = authOptions(db, {
    sendLoginCode,
    production: opts.production ?? false,
    appUrl: APP_URL,
    turnstile: { secretKey: "t".repeat(20), verifyUrl: captchaStub.url },
    clock,
    otpExpiresIn: opts.otpExpiresIn,
    logger,
    limitIdentity: createIdentityLimiter({ limiter }),
    staffEvents,
    pwnedCheck: true,
  });
  // `testUtils` cria sessões reais (passando pelos mesmos hooks) sem o fluxo de e-mail; só em teste.
  const auth = betterAuth({
    ...base,
    // Sem a checagem de senha vazada (HIBP): ela consulta a rede, que o teste não toca. A
    // configuração de produção segue com o plugin (há teste próprio que confere isso).
    plugins: [...base.plugins.filter((p) => p.id !== "have-i-been-pwned"), testUtils()],
    secret: TEST_SECRET,
    baseURL: APP_URL,
  });
  const handle = createAuthRouteHandler({
    auth,
    limiter,
    logger,
    newRequestId: () => "req-test",
    loginCodeGate,
  });

  async function post(
    path: string,
    body: unknown,
    o: { ip?: string; token?: string | null; cookie?: string; userAgent?: string } = {},
  ) {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      origin: APP_URL,
    };
    if (o.ip) headers["x-nf-client-connection-ip"] = o.ip;
    if (o.token !== null) headers["x-captcha-response"] = o.token ?? GOOD_TOKEN;
    if (o.cookie) headers.cookie = o.cookie;
    if (o.userAgent) headers["user-agent"] = o.userAgent;
    return handle(
      new Request(`${APP_URL}/api/auth${path}`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      }),
    );
  }

  /** Pede o código e devolve o que chegou no "e-mail". */
  async function requestCode(email: string, o: { ip?: string } = {}) {
    const res = await post("/email-otp/send-verification-otp", { email, type: "sign-in" }, o);
    return { res, code: /\b(\d{6})\b/.exec(emailSender.last(email)?.text ?? "")?.[1] };
  }

  /** Sessão real do Better Auth para um usuário existente; devolve os headers com o cookie assinado. */
  async function login(userId: string): Promise<Headers> {
    const ctx = (await auth.$context) as unknown as {
      test: { login(o: { userId: string }): Promise<{ headers: Headers }> };
    };
    return (await ctx.test.login({ userId })).headers;
  }

  /** Funcionário com senha (conta `credential`), como a CLI da Task 13 vai criar. */
  async function seedStaff(o: {
    email: string;
    role: "ADMIN" | "BARBER";
    password: string;
    userId?: string;
  }) {
    const userId = o.userId ?? crypto.randomUUID();
    const ctx = (await auth.$context) as unknown as {
      password: { hash(p: string): Promise<string> };
    };
    const now = new Date();
    await db.insert(s.user).values({
      id: userId,
      name: "Funcionário de Teste",
      email: o.email,
      emailVerified: true,
      role: o.role,
      profileCompletedAt: now,
    });
    await db.insert(s.account).values({
      id: crypto.randomUUID(),
      userId,
      accountId: userId,
      providerId: "credential",
      password: await ctx.password.hash(o.password),
    });
    return userId;
  }

  /** O mesmo que o container do app entrega às rotas, ligado ao banco de teste e ao relógio do kit. */
  const sessionRepo = createSessionRepo(db);
  const sessionDeps = { auth, repo: sessionRepo, clock };
  const container = {
    revokeOtherSessions: sessionRepo.revokeOtherSessions,
    withRoute: createRouteFactory({
      requireSession: (headers, o) => requireSession(headers, o, sessionDeps),
      limiter,
      clock,
      logger,
      appOrigin: APP_URL,
      newRequestId: () => "req-test",
    }),
    services: {
      completeProfile: (
        ...args: Parameters<typeof completeProfile> extends [unknown, ...infer R] ? R : never
      ) => completeProfile({ repo: createClientRepo(db) }, ...args),
    },
  };

  return {
    auth,
    login,
    seedStaff,
    container,
    clock,
    redis,
    emailSender,
    logs,
    captchaStub,
    post,
    requestCode,
    stop: () => new Promise<void>((r) => captchaStub.server.close(() => r())),
  };
}
export type AuthKit = Awaited<ReturnType<typeof createAuthKit>>;

export function cookiesOf(res: Response): string[] {
  return res.headers.getSetCookie();
}
