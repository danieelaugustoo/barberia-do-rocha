import { describe, expect, it } from "vitest";
import { buildSecurityHeaders, staticSecurityHeaders } from "@/shared/security/headers";

const h = buildSecurityHeaders("abc123", { isDev: false });

describe("staticSecurityHeaders (valem para toda rota, inclusive /api)", () => {
  it("não inclui CSP (o nonce é por requisição) e é parte de buildSecurityHeaders", () => {
    const base = staticSecurityHeaders();
    expect(base["Content-Security-Policy"]).toBeUndefined();
    expect(Object.keys(base).sort()).toEqual([
      "Cross-Origin-Opener-Policy",
      "Permissions-Policy",
      "Referrer-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
    ]);
    expect(buildSecurityHeaders("n", { isDev: false })).toMatchObject(base);
  });
});

describe("buildSecurityHeaders", () => {
  it("CSP com nonce e sem unsafe-inline em scripts", () => {
    const csp = h["Content-Security-Policy"];
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-eval'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it("atributos style inline passam (next/image, Radix), <style> exige nonce", () => {
    const csp = h["Content-Security-Policy"];
    expect(csp).toContain("style-src-attr 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'nonce-abc123'");
    expect(csp).not.toMatch(/(^|; )style-src [^;]*'unsafe-inline'/);
  });

  it("em desenvolvimento libera unsafe-eval só em script-src", () => {
    const dev = buildSecurityHeaders("abc123", { isDev: true })["Content-Security-Policy"];
    expect(dev).toMatch(/script-src[^;]*'unsafe-eval'/);
    expect(dev).not.toMatch(/(default|style)-src[^;]*'unsafe-eval'/);
  });

  it("o nonce muda a cada chamada com nonce diferente", () => {
    expect(buildSecurityHeaders("outro", { isDev: false })["Content-Security-Policy"]).toContain(
      "'nonce-outro'",
    );
  });

  it("demais headers", () => {
    expect(h["Strict-Transport-Security"]).toBe("max-age=31536000; includeSubDomains");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=()");
    expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
  });
});
