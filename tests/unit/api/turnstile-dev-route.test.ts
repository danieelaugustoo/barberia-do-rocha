import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/dev/turnstile-verify/route";

afterEach(() => vi.unstubAllEnvs());

const call = (response: string) =>
  POST(
    new Request("http://localhost/api/dev/turnstile-verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ response }),
    }),
  );

describe("/api/dev/turnstile-verify (substituto do siteverify, só para teste)", () => {
  it("sem TURNSTILE_VERIFY_URL (ou seja, em produção, onde ela é proibida) responde 404", async () => {
    vi.stubEnv("TURNSTILE_VERIFY_URL", "");
    expect((await call("stub-token")).status).toBe(404);
  });

  it("com TURNSTILE_VERIFY_URL (só em teste e dev): stub-token passa e qualquer outro falha", async () => {
    vi.stubEnv("TURNSTILE_VERIFY_URL", "http://localhost:3100/api/dev/turnstile-verify");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3100");
    const ok = await (await call("stub-token")).json();
    expect(ok).toMatchObject({ success: true, hostname: "localhost", action: "login" });
    const bad = await (await call("outro")).json();
    expect(bad.success).toBe(false);
  });
});
