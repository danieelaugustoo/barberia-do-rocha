import type { Clock } from "@/shared/time";

export { MemoryRedis } from "@/shared/ratelimit";

/** Relógio de teste que anda só quando mandamos. */
export function manualClock(
  startIso: string,
): Clock & { advance(seconds: number): void; set(iso: string): void } {
  let t = new Date(startIso).getTime();
  return {
    now: () => new Date(t),
    advance(seconds: number) {
      t += seconds * 1000;
    },
    set(iso: string) {
      t = new Date(iso).getTime();
    },
  };
}
