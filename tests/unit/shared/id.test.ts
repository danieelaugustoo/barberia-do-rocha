import { describe, expect, it } from "vitest";
import { uuidv7 } from "@/shared/id";

describe("uuidv7", () => {
  it("tem formato de UUID v7 (versão 7, variante 10xx)", () => {
    expect(uuidv7(1_700_000_000_000)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("os 48 primeiros bits são o instante em milissegundos", () => {
    const ms = 1_700_000_000_123;
    expect(parseInt(uuidv7(ms).replace(/-/g, "").slice(0, 12), 16)).toBe(ms);
  });

  it("é ordenável por tempo", () => {
    const t = 1_700_000_000_000;
    const ids = [uuidv7(t + 120_000), uuidv7(t), uuidv7(t + 60_000)];
    expect([...ids].sort()).toEqual([ids[1], ids[2], ids[0]]);
  });

  it("dois ids no mesmo instante diferem", () => {
    expect(uuidv7(5_000)).not.toBe(uuidv7(5_000));
  });

  it("sem argumento usa o relógio atual", () => {
    const before = Date.now();
    const ms = parseInt(uuidv7().replace(/-/g, "").slice(0, 12), 16);
    expect(ms).toBeGreaterThanOrEqual(before);
    expect(ms).toBeLessThanOrEqual(Date.now());
  });
});
