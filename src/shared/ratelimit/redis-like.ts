/** O mínimo de Redis que o limitador usa. Produção: Upstash. Testes: MemoryRedis. */
export interface RedisLike {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;
  /** Segundos restantes; -2 se a chave não existe, -1 se não expira (como o Redis). */
  ttl(key: string): Promise<number>;
  get(key: string): Promise<number | null>;
  set(key: string, value: number, opts: { ex: number }): Promise<void>;
}
