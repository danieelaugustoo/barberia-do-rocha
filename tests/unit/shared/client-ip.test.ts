import { describe, expect, it } from "vitest";
import { clientIp } from "@/shared/http/client-ip";

const h = (init: Record<string, string>) => new Headers(init);

describe("clientIp (só o header da Netlify)", () => {
  it("aceita IPv4 e IPv6 válidos", () => {
    expect(clientIp(h({ "x-nf-client-connection-ip": "203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientIp(h({ "x-nf-client-connection-ip": "2001:db8::1" }))).toBe("2001:db8::1");
    expect(clientIp(h({ "x-nf-client-connection-ip": " 203.0.113.7 " }))).toBe("203.0.113.7");
  });

  it("sem o header, devolve null", () => {
    expect(clientIp(h({}))).toBeNull();
  });

  it("valor inválido, lista ou vazio nunca vira IP", () => {
    for (const bad of ["nao-e-ip", "1.2.3.4, 5.6.7.8", "999.1.1.1", ""]) {
      expect(clientIp(h({ "x-nf-client-connection-ip": bad }))).toBeNull();
    }
  });

  it("Review Focus 5: X-Forwarded-For forjado pelo atacante é ignorado", () => {
    expect(clientIp(h({ "x-forwarded-for": "9.9.9.9" }))).toBeNull();
    expect(
      clientIp(h({ "x-forwarded-for": "9.9.9.9", "x-nf-client-connection-ip": "203.0.113.7" })),
    ).toBe("203.0.113.7");
  });
});
