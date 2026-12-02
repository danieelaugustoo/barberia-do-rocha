import { describe, expect, it } from "vitest";
import { formatWait, maskEmail } from "@/app/(public)/entrar/format";
import { maskPhone } from "@/app/(cliente)/cadastro/phone-mask";

describe("maskEmail", () => {
  it("mostra só a primeira letra e o domínio", () => {
    expect(maskEmail("daniel@gmail.com")).toBe("d****@gmail.com");
    expect(maskEmail("a@x.com")).toBe("a****@x.com");
  });
  it("usa o último @ e não quebra sem @", () => {
    expect(maskEmail("sem-arroba")).toBe("sem-arroba");
    expect(maskEmail("@x.com")).toBe("@x.com");
  });
});

describe("formatWait", () => {
  it.each([
    [1, "1 segundo"],
    [40, "40 segundos"],
    [60, "1 minuto"],
    [61, "2 minutos"],
    [899, "15 minutos"],
    [3540, "59 minutos"],
    [3600, "1 hora"],
    [3601, "2 horas"],
    [0, "1 segundo"],
  ])("%i s → %s", (seconds, text) => expect(formatWait(seconds)).toBe(text));
});

describe("maskPhone", () => {
  it.each([
    ["", ""],
    ["1", "(1"],
    ["11", "(11"],
    ["119", "(11) 9"],
    ["11912", "(11) 912"],
    ["119123", "(11) 9123"],
    ["1191234", "(11) 91234"],
    ["11912345", "(11) 91234-5"],
    ["11912345678", "(11) 91234-5678"],
    ["(11) 91234-5678 99", "(11) 91234-5678"],
    ["abc", ""],
  ])("%j → %j", (raw, masked) => expect(maskPhone(raw)).toBe(masked));
});
