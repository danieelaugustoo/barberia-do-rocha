// Senha, token, segredo, código, OTP, cookie, autorização, chaves, frase, assinatura, credencial e
// o IP puro (que só entra na auditoria como HMAC).
const SENSITIVE_KEY =
  /password|senha|token|secret|code|otp|cookie|authorization|passphrase|pwd|api.?key|private.?key|signature|credential|^ip$|^ip.?address$/i;
const REMOVED = "[removido]";
const MAX_DEPTH = 10;
export const MAX_AUDIT_BYTES = 20 * 1024;
const PREVIEW_CHARS = 2000;

function clean(value: unknown, depth: number, ancestors: object[]): unknown {
  if (value === null || typeof value === "string" || typeof value === "number") return value;
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "object") return undefined; // função, símbolo, undefined
  if (ancestors.includes(value)) return "[circular]";
  if (depth >= MAX_DEPTH) return "[profundo]";
  const next = [...ancestors, value];
  if (Array.isArray(value)) return value.map((item) => clean(item, depth + 1, next));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    const cleaned = SENSITIVE_KEY.test(key) ? REMOVED : clean(item, depth + 1, next);
    if (cleaned !== undefined) out[key] = cleaned;
  }
  return out;
}

/**
 * Prepara `before`/`after` para o log de auditoria (05, 5.12): chaves de senha, token, segredo,
 * código, OTP, cookie e autorização viram "[removido]" em qualquer profundidade; passa de 20 KB
 * serializado, vira um aviso com o tamanho e uma prévia curta (já saneada).
 */
export function sanitizeForAudit(value: unknown): unknown {
  const cleaned = clean(value, 0, []);
  if (cleaned === undefined) return undefined;
  const json = JSON.stringify(cleaned);
  const bytes = new TextEncoder().encode(json).length;
  if (bytes <= MAX_AUDIT_BYTES) return cleaned;
  return { truncado: true, tamanhoBytes: bytes, previa: json.slice(0, PREVIEW_CHARS) };
}
