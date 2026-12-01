import { describe, expect, it } from "vitest";
import { DomainError } from "@/shared/errors";

describe("DomainError", () => {
  it("carrega código e metadados e é um Error", () => {
    const e = new DomainError("SLOT_TAKEN", { barberId: "b1" });
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("SLOT_TAKEN");
    expect(e.meta).toEqual({ barberId: "b1" });
    expect(e.name).toBe("DomainError");
    expect(e.message).toBe("SLOT_TAKEN");
  });

  it("metadados são opcionais", () => {
    expect(new DomainError("NOT_FOUND").meta).toBeUndefined();
  });
});
