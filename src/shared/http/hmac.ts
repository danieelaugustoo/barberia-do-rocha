import { createHmac } from "node:crypto";

/** HMAC-SHA256 em hexadecimal: e-mail e IP viram isto antes de virar chave do Redis ou auditoria. */
export function hmacHex(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}
