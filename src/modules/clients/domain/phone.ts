// DDDs em uso no Brasil (Anatel). Qualquer outro número de 2 dígitos não existe.
const DDDS = new Set(
  (
    "11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 " +
    "51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 " +
    "91 92 93 94 95 96 97 98 99"
  ).split(" "),
);

// Só dígitos, espaços, parênteses, hífen e um "+" no início; qualquer outra coisa é recusada.
const ALLOWED = /^\+?[\d\s()-]+$/;

/**
 * WhatsApp do cliente → E.164 (`+5511912345678`). Só celular brasileiro: DDD válido + 9 dígitos
 * começando em 9. Aceita `(11) 91234-5678`, `11912345678` e `+55 11 91234-5678`. Qualquer outra
 * coisa devolve null (o chamador transforma em erro de validação do campo).
 */
export function normalizeBrPhone(raw: string): string | null {
  const text = raw.trim();
  if (!ALLOWED.test(text)) return null;
  let digits = text.replace(/\D/g, "");
  // Com "+", o país tem que ser o Brasil (55): "+1 292 …" não pode virar DDD 12 por coincidência.
  if (text.startsWith("+") && !(digits.length === 13 && digits.startsWith("55"))) return null;
  if (digits.length === 13 && digits.startsWith("55")) digits = digits.slice(2);
  if (digits.length !== 11) return null;
  const ddd = digits.slice(0, 2);
  if (!DDDS.has(ddd) || digits[2] !== "9") return null;
  return `+55${digits}`;
}
