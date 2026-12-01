import { expect, test } from "@playwright/test";

const nonceOf = (csp: string) => /'nonce-([^']+)'/.exec(csp)?.[1];

test("CSP com nonce que bate com o HTML, sem x-powered-by", async ({ request }) => {
  const res = await request.get("/");
  expect(res.status()).toBe(200);
  const csp = res.headers()["content-security-policy"] ?? "";
  const nonce = nonceOf(csp);
  expect(nonce).toBeTruthy();
  expect(await res.text()).toContain(`nonce="${nonce}"`);
  expect(res.headers()["x-powered-by"]).toBeUndefined();
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["strict-transport-security"]).toContain("max-age=31536000");
});

test("o nonce é novo a cada requisição", async ({ request }) => {
  const a = nonceOf((await request.get("/")).headers()["content-security-policy"] ?? "");
  const b = nonceOf((await request.get("/")).headers()["content-security-policy"] ?? "");
  expect(a).toBeTruthy();
  expect(a).not.toBe(b);
});

test("sem violação de CSP no navegador", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/content security policy/i.test(m.text())) violations.push(m.text());
  });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect(violations).toEqual([]);
});

test("I6: rotas /api (e 404) também recebem os headers de segurança", async ({ request }) => {
  const res = await request.get("/api/nao-existe");
  expect(res.status()).toBe(404);
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["strict-transport-security"]).toContain("max-age=31536000");
  expect(res.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(res.headers()["cross-origin-opener-policy"]).toBe("same-origin");
  expect(res.headers()["x-powered-by"]).toBeUndefined();
});
