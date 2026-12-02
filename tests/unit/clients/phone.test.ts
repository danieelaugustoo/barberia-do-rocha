import { describe, expect, it } from "vitest";
import { normalizeBrPhone } from "@/modules/clients/domain/phone";

describe("normalizeBrPhone (WhatsApp do cliente → E.164)", () => {
  it.each([
    ["(11) 91234-5678", "+5511912345678"],
    ["11912345678", "+5511912345678"],
    ["+55 11 91234-5678", "+5511912345678"],
    ["+5511912345678", "+5511912345678"],
    ["  (21) 98765-4321 ", "+5521987654321"],
    ["(55) 99999-0000", "+5555999990000"], // DDD 55 (RS) não se confunde com o código do país
    ["5555999990000", "+5555999990000"],
  ])("aceita %s", (raw, expected) => {
    expect(normalizeBrPhone(raw)).toBe(expected);
  });

  it.each([
    ["", "vazio"],
    ["   ", "só espaços"],
    ["(00) 91234-5678", "DDD 00 não existe"],
    ["(10) 91234-5678", "DDD 10 não existe"],
    ["(20) 91234-5678", "DDD 20 não existe"],
    ["(11) 1234-5678", "8 dígitos (fixo ou antigo)"],
    ["(11) 81234-5678", "celular tem que começar com 9"],
    ["(11) 91234-567", "dígito faltando"],
    ["(11) 91234-56789", "dígito sobrando"],
    ["abc", "letras"],
    ["(11) 9abcd-5678", "letras no meio"],
    ["+1 202 555 0143", "outro país"],
    ["+1 292 912 3456", "outro país que coincide com DDD e 9"],
    ["+11 91234 5678", "+ sem o código 55"],
    ["+55 11 91234-5678 ramal 2", "texto extra"],
    ["11 91234 5678 \u0000", "caractere de controle"],
  ])("recusa %j (%s)", (raw) => {
    expect(normalizeBrPhone(raw)).toBeNull();
  });
});
