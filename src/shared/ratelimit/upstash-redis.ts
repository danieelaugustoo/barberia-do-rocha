import type { RedisLike } from "./redis-like";

type UpstashClient = {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  ttl(key: string): Promise<number>;
  get(key: string): Promise<unknown>;
  set(key: string, value: number, opts: { ex: number }): Promise<unknown>;
};

/** Adaptador fino sobre `@upstash/redis` (o `Redis` do pacote satisfaz UpstashClient). */
export class UpstashRedisAdapter implements RedisLike {
  constructor(private client: UpstashClient) {}
  incr(key: string) {
    return this.client.incr(key);
  }
  async expire(key: string, seconds: number) {
    await this.client.expire(key, seconds);
  }
  ttl(key: string) {
    return this.client.ttl(key);
  }
  async get(key: string) {
    const v = await this.client.get(key);
    return v === null || v === undefined ? null : Number(v);
  }
  async set(key: string, value: number, opts: { ex: number }) {
    await this.client.set(key, value, opts);
  }
}
