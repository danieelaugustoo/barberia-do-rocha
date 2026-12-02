import { describe, expect, it } from "vitest";
import { lockSeconds, secondsUntilAllowed, slidingCount } from "@/shared/ratelimit";

describe("slidingCount", () => {
  it("pondera a janela anterior pelo que falta dela", () => {
    expect(
      slidingCount({ current: 2, previous: 10, elapsedSeconds: 450, windowSeconds: 900 }),
    ).toBe(7);
    expect(slidingCount({ current: 2, previous: 10, elapsedSeconds: 0, windowSeconds: 900 })).toBe(
      12,
    );
    expect(
      slidingCount({ current: 2, previous: 10, elapsedSeconds: 900, windowSeconds: 900 }),
    ).toBe(2);
  });
});

describe("lockSeconds (espera progressiva, com teto)", () => {
  it.each([
    [1, 60],
    [2, 120],
    [3, 240],
    [6, 1920],
    [7, 3600],
    [20, 3600],
  ])("%i violações → %i s", (strikes, expected) => {
    expect(lockSeconds(strikes)).toBe(expected);
  });
});

describe("secondsUntilAllowed (tempo exato até liberar)", () => {
  const w = 900;
  it("estourou o limite dentro da janela: espera a janela virar e a contagem anterior decair", () => {
    // limite 3, 4ª tentativa (c=4), sem janela anterior, 100 s dentro da janela
    expect(
      secondsUntilAllowed({
        current: 4,
        previous: 0,
        elapsedSeconds: 100,
        windowSeconds: w,
        limit: 3,
      }),
    ).toBe(1250);
  });
  it("contagem da janela anterior ainda pesa: espera dentro da mesma janela", () => {
    // limite 5, c=3, p=10, e=100: (3+1) + 10*(1-(100+s)/900) <= 5  →  s = 710
    expect(
      secondsUntilAllowed({
        current: 3,
        previous: 10,
        elapsedSeconds: 100,
        windowSeconds: w,
        limit: 5,
      }),
    ).toBe(710);
  });
  it("nunca devolve menos de 1 segundo", () => {
    expect(
      secondsUntilAllowed({
        current: 1,
        previous: 0,
        elapsedSeconds: 899,
        windowSeconds: w,
        limit: 1,
      }),
    ).toBeGreaterThanOrEqual(1);
  });
});
