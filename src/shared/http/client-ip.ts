import { isIP } from "node:net";

/**
 * IP do cliente SÓ pelo header que a Netlify define na borda. `X-Forwarded-For` é ignorado de
 * propósito: o atacante controla esse header. Sem IP válido devolve null (o limitador usa um balde
 * compartilhado, mais restrito). Confirmar o header no deploy real (docs/especificacao/10).
 */
export function clientIp(headers: Headers): string | null {
  const value = headers.get("x-nf-client-connection-ip")?.trim();
  return value && isIP(value) !== 0 ? value : null;
}
