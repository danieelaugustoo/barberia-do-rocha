import { hmacHex } from "../http/hmac";
import { toLocalDate, type Clock } from "../time";
import { lockSeconds, secondsUntilAllowed, slidingCount } from "./algorithm";
import { POLICIES, type PolicyName, type PolicyRule } from "./policies";
import type { RedisLike } from "./redis-like";

export type Decision =
  | { allowed: true }
  | { allowed: false; reason: "LIMITED"; retryAfterSeconds: number }
  | { allowed: false; reason: "UNAVAILABLE" };

type Ids = Partial<Record<PolicyRule["by"], string | null>>;

// Mesma pessoa, mesmo balde (NFKC, minúsculas, sem espaços). Cópia consciente de normalizeEmail:
// shared não importa de @/modules.
const canonical = (by: PolicyRule["by"], value: string) =>
  by === "email" || by === "account" ? value.normalize("NFKC").toLowerCase().trim() : value;

const DAY = 86_400;

export class RateLimiter {
  constructor(
    private deps: {
      redis: RedisLike;
      clock: Clock;
      hmacSecret: string;
      onError?: (error: unknown, policy: PolicyName) => void;
    },
  ) {}

  /**
   * Avalia as regras da política: as de IP primeiro e, ao primeiro "não", para (as seguintes não
   * gastam balde: quem já foi barrado pelo próprio IP não consome o limite de outra pessoa).
   * `scope` "ip" avalia só as de IP; "identity" só as de e-mail/conta/usuário; "all" (padrão) todas.
   */
  async check(
    policy: PolicyName,
    ids: Ids,
    scope: "all" | "ip" | "identity" = "all",
  ): Promise<Decision> {
    const cfg = POLICIES[policy];
    try {
      const nowSec = Math.floor(this.deps.clock.now().getTime() / 1000);
      const rules = cfg.rules
        .filter((r) => scope === "all" || (scope === "ip") === (r.by === "ip"))
        .sort((a, b) => Number(b.by === "ip") - Number(a.by === "ip"));
      for (const rule of rules) {
        const h = hmacHex(this.deps.hmacSecret, `${rule.by}:${this.subject(rule, ids)}`);
        const wait = await this.checkRule(policy, rule, h, nowSec);
        if (wait !== null) return { allowed: false, reason: "LIMITED", retryAfterSeconds: wait };
      }
      return { allowed: true };
    } catch (error) {
      this.deps.onError?.(error, policy);
      return cfg.failClosed ? { allowed: false, reason: "UNAVAILABLE" } : { allowed: true };
    }
  }

  /** O que identifica o balde (já canônico): o e-mail e o IP, separados, quando a regra é dos dois. */
  private subject(rule: PolicyRule, ids: Ids): string {
    const ip = ids.ip ?? "sem-ip";
    if (rule.by === "ip") return ip;
    if (rule.by === "email-ip") {
      if (ids.email === undefined || ids.email === null)
        throw new Error("rate limit: id ausente (email)");
      return `${canonical("email", ids.email)}|${ip}`;
    }
    const raw = ids[rule.by];
    if (raw === undefined || raw === null) throw new Error(`rate limit: id ausente (${rule.by})`);
    return canonical(rule.by, raw);
  }

  /** Segundos até poder tentar de novo, ou null se a tentativa passa. */
  private async checkRule(
    policy: PolicyName,
    rule: PolicyRule,
    h: string,
    nowSec: number,
  ): Promise<number | null> {
    const { redis } = this.deps;
    const w = rule.windowSeconds;
    const windowIndex = Math.floor(nowSec / w);
    const elapsed = nowSec - windowIndex * w;
    const base = `rl:${policy}:${rule.by}:${h}`;
    const lockKey = `rl:lock:${policy}:${rule.by}:${h}`;

    if (rule.progressive) {
      const locked = await redis.ttl(lockKey);
      if (locked > 0) return locked;
    }

    const currentKey = `${base}:${windowIndex}`;
    const current = await redis.incr(currentKey);
    if (current === 1) await redis.expire(currentKey, 2 * w);
    const previous = (await redis.get(`${base}:${windowIndex - 1}`)) ?? 0;

    const count = slidingCount({ current, previous, elapsedSeconds: elapsed, windowSeconds: w });
    if (count <= rule.limit) return null;

    let wait = secondsUntilAllowed({
      current,
      previous,
      elapsedSeconds: elapsed,
      windowSeconds: w,
      limit: rule.limit,
    });
    if (rule.progressive) {
      const strikeKey = `rl:strike:${policy}:${rule.by}:${h}`;
      const strikes = await redis.incr(strikeKey);
      if (strikes === 1) await redis.expire(strikeKey, DAY);
      wait = Math.max(wait, lockSeconds(strikes));
      await redis.set(lockKey, 1, { ex: wait });
    }
    return wait;
  }

  /** Teto diário (ex.: códigos de login) pelo dia LOCAL de São Paulo. */
  async consumeDaily(name: string, cap: number): Promise<{ allowed: boolean; used: number }> {
    const key = `cap:${name}:${toLocalDate(this.deps.clock.now())}`;
    const used = await this.deps.redis.incr(key);
    if (used === 1) await this.deps.redis.expire(key, 36 * 3600);
    return { allowed: used <= cap, used };
  }

  /** Olha o contador do dia sem gastar: serve para recusar com honestidade antes do trabalho caro. */
  async peekDaily(name: string, cap: number): Promise<{ exhausted: boolean; used: number }> {
    const used =
      (await this.deps.redis.get(`cap:${name}:${toLocalDate(this.deps.clock.now())}`)) ?? 0;
    return { exhausted: used >= cap, used };
  }
}
