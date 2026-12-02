import type { Clock } from "../time";
import type { RedisLike } from "./redis-like";

type Entry = { value: number; expiresAtMs: number | null };

/** Redis em memória com expiração por relógio injetável. SÓ para testes e dev; nunca em produção. */
export class MemoryRedis implements RedisLike {
  private store = new Map<string, Entry>();
  constructor(private clock: Clock) {}

  private live(key: string): Entry | undefined {
    const e = this.store.get(key);
    if (e && e.expiresAtMs !== null && e.expiresAtMs <= this.clock.now().getTime()) {
      this.store.delete(key);
      return undefined;
    }
    return e;
  }

  async incr(key: string) {
    const e = this.live(key);
    if (!e) {
      this.store.set(key, { value: 1, expiresAtMs: null });
      return 1;
    }
    e.value += 1;
    return e.value;
  }
  async expire(key: string, seconds: number) {
    const e = this.live(key);
    if (e) e.expiresAtMs = this.clock.now().getTime() + seconds * 1000;
  }
  async ttl(key: string) {
    const e = this.live(key);
    if (!e) return -2;
    if (e.expiresAtMs === null) return -1;
    return Math.ceil((e.expiresAtMs - this.clock.now().getTime()) / 1000);
  }
  async get(key: string) {
    return this.live(key)?.value ?? null;
  }
  async set(key: string, value: number, opts: { ex: number }) {
    this.store.set(key, { value, expiresAtMs: this.clock.now().getTime() + opts.ex * 1000 });
  }
  /** Para testes conferirem que nenhuma chave guarda dado pessoal. */
  keys(): string[] {
    return [...this.store.keys()].filter((k) => this.live(k));
  }
}
