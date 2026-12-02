import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetDb } from "../helpers";
import { cookiesOf, createAuthKit, type AuthKit } from "./kit";

let kit: AuthKit;
beforeAll(async () => {
  kit = await createAuthKit({ production: true });
});
afterAll(() => kit.stop());
beforeEach(resetDb);

describe("cookie de sessão em modo produção (05, 5.4)", () => {
  it("usa o prefixo __Host- com Secure, HttpOnly, SameSite=Lax, Path=/ e sem Domain", async () => {
    const { code } = await kit.requestCode("ana@example.com", { ip: "203.0.113.20" });
    const res = await kit.post(
      "/sign-in/email-otp",
      { email: "ana@example.com", otp: code },
      { ip: "203.0.113.20", token: null },
    );
    expect(res.status).toBe(200);
    const cookie = cookiesOf(res).find((c) => c.includes("session_token"));
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/^__Host-/);
    expect(cookie).toMatch(/Secure/i);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    expect(cookie).not.toMatch(/Domain=/i);
  });
});
