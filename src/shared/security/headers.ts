/** Cloudflare Turnstile (captcha do login): script, iframe do desafio e a verificação. */
const TURNSTILE = "https://challenges.cloudflare.com";

/** Headers sem nonce: valem para TODA rota, inclusive /api e 404 (usados em next.config.ts e no proxy). */
export function staticSecurityHeaders(): Record<string, string> {
  return {
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
}

/** Headers de segurança de toda resposta de página (05, 5.10). O nonce é novo a cada requisição. */
export function buildSecurityHeaders(
  nonce: string,
  opts: { isDev: boolean },
): Record<string, string> {
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${TURNSTILE}${opts.isDev ? " 'unsafe-eval'" : ""}`,
    `frame-src 'self' ${TURNSTILE}`,
    `connect-src 'self' ${TURNSTILE}`,
    `style-src 'self' 'nonce-${nonce}'`,
    // Atributos style="..." renderizados no HTML (next/image, bibliotecas de UI). Elementos <style> seguem com nonce.
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  return { "Content-Security-Policy": csp, ...staticSecurityHeaders() };
}
