import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./support";
import {
  code,
  createStaff,
  enroll,
  NEW_PASSWORD,
  passwordLogin,
  signOut,
  sql,
} from "./staff-support";

test.use({ colorScheme: "light" });

async function axe(page: Page) {
  await expect(page).toHaveTitle(/\S/); // título presente: a página terminou de trocar
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

async function loginWithTotp(page: Page, email: string, secret: string, stepsAhead = 1) {
  await passwordLogin(page, email, NEW_PASSWORD);
  await page.getByLabel("Código de 6 dígitos").fill(code(secret, stepsAhead));
  await expect(page).toHaveURL(/\/admin$/);
}

test("funcionário novo é forçado a concluir a inscrição, e sem ela o painel e a API ficam fechados", async ({
  page,
  context,
}) => {
  const staff = await createStaff();
  await passwordLogin(page, staff.email, staff.tempPassword);
  await expect(page).toHaveURL(/\/admin\/seguranca$/);
  await expect(page.getByRole("heading", { name: "Troque a senha provisória" })).toBeVisible();

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/seguranca$/);
  const api = await page.request.get("/api/v1/admin/me");
  expect(api.status()).toBe(403);
  expect((await api.json()).code).toBe("ENROLLMENT_REQUIRED");

  // Terminar a inscrição libera o painel e a API.
  const { recoveryCodes } = await enroll(page, context, staff, { alreadyLoggedIn: true });
  expect(recoveryCodes).toHaveLength(10);
  const ok = await page.request.get("/api/v1/admin/me");
  expect(ok.status()).toBe(200);
  await page.goto("/admin");
  await expect(page.getByTestId("panel-title")).toBeVisible();
});

test("a senha provisória não vale depois da troca, e a nova entra com o app autenticador", async ({
  page,
  context,
}) => {
  const staff = await createStaff();
  const { secret } = await enroll(page, context, staff);
  await signOut(page);

  await passwordLogin(page, staff.email, staff.tempPassword);
  await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();

  await loginWithTotp(page, staff.email, secret);
  await expect(page.getByTestId("panel-title")).toBeVisible();
});

test("entra só com a passkey, sem digitar e-mail nem senha", async ({ page, context }) => {
  const staff = await createStaff();
  await enroll(page, context, staff);
  await signOut(page);
  await page.getByRole("button", { name: "Entrar com passkey" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId("panel-title")).toBeVisible();
});

test("código de recuperação funciona uma vez e o segundo uso falha", async ({ page, context }) => {
  const staff = await createStaff();
  const { recoveryCodes } = await enroll(page, context, staff);
  const [first] = recoveryCodes;
  await signOut(page);

  await passwordLogin(page, staff.email, NEW_PASSWORD);
  await page.getByRole("button", { name: "Usar um código de recuperação" }).click();
  await page.getByLabel("Código de recuperação").fill(first!);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await signOut(page);

  await passwordLogin(page, staff.email, NEW_PASSWORD);
  await page.getByRole("button", { name: "Usar um código de recuperação" }).click();
  await page.getByLabel("Código de recuperação").fill(first!);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByText("Código de recuperação incorreto ou já usado.")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/entrar$/);
});

test("código do app errado repetido leva a 429 com Retry-After", async ({ page, context }) => {
  const staff = await createStaff();
  const { secret } = await enroll(page, context, staff);
  await signOut(page);
  await passwordLogin(page, staff.email, NEW_PASSWORD);
  await expect(page.getByLabel("Código de 6 dígitos")).toBeVisible();

  const right = code(secret, 1);
  const wrong = right === "000000" ? "111111" : "000000";
  let last: { status: number; retryAfter: string | null } = { status: 0, retryAfter: null };
  for (let i = 0; i < 14; i++) {
    const res = await page.request.post("/api/auth/two-factor/verify-totp", {
      data: { code: wrong },
    });
    last = { status: res.status(), retryAfter: res.headers()["retry-after"] ?? null };
    if (last.status === 429) break;
  }
  expect(last.status).toBe(429);
  expect(Number(last.retryAfter)).toBeGreaterThan(0);
  // Mesmo com o código certo, a tela respeita a espera.
  await page.getByLabel("Código de 6 dígitos").fill(right);
  await expect(page.getByText(/Muitas tentativas/)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/entrar$/);
});

test("ação sensível com sessão de mais de 10 minutos pede para confirmar a identidade", async ({
  page,
  context,
}) => {
  const staff = await createStaff();
  const { secret } = await enroll(page, context, staff);
  await page.goto("/admin/seguranca");
  await sql(`UPDATE session SET created_at = now() - interval '11 minutes' WHERE user_id = $1`, [
    staff.userId,
  ]);
  await page.getByRole("button", { name: "Encerrar todas as outras sessões" }).click();
  const dialog = page.getByTestId("step-up");
  await expect(dialog.getByRole("heading", { name: "Confirme sua identidade" })).toBeVisible();

  await dialog.getByLabel("Senha", { exact: true }).fill(NEW_PASSWORD);
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await dialog.getByLabel("Código de 6 dígitos").fill(code(secret, 1));
  await expect(page.getByTestId("revoke-result")).toBeVisible();
});

test("sessão parada por mais de 30 minutos cai", async ({ page, context }) => {
  const staff = await createStaff();
  await enroll(page, context, staff);
  await sql(`UPDATE session SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, [
    staff.userId,
  ]);
  const api = await page.request.get("/api/v1/admin/me");
  expect(api.status()).toBe(401);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/entrar$/);
});

test("sessão de 8 horas no total cai mesmo com uso contínuo", async ({ page, context }) => {
  const staff = await createStaff();
  await enroll(page, context, staff);
  await sql(
    `UPDATE session SET max_expires_at = now() - interval '1 minute', expires_at = now() + interval '20 minutes' WHERE user_id = $1`,
    [staff.userId],
  );
  expect((await page.request.get("/api/v1/admin/me")).status()).toBe(401);
});

test("cliente não entra no painel de funcionários", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/entrar$/);
  await page.goto("/admin/seguranca");
  await expect(page).toHaveURL(/\/admin\/entrar$/);
});

test("axe: sem violações em /admin/entrar e em cada passo de /admin/seguranca, tema claro", async ({
  page,
  context,
}) => {
  const staff = await createStaff();
  await page.goto("/admin/entrar");
  await axe(page);
  await passwordLogin(page, staff.email, staff.tempPassword);
  await expect(page.getByRole("heading", { name: "Troque a senha provisória" })).toBeVisible();
  await axe(page);

  await page.getByLabel("Senha provisória", { exact: true }).fill(staff.tempPassword);
  await page.getByLabel("Nova senha", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("Repita a nova senha").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByRole("heading", { name: "Ative o app autenticador" })).toBeVisible();
  await axe(page);
  await page.getByLabel("Sua senha").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Gerar código de configuração" }).click();
  await expect(page.getByTestId("recovery-codes")).toBeVisible();
  await axe(page);
  void context;
});

test("a inscrição e o login funcionam só pelo teclado", async ({ page }) => {
  const staff = await createStaff();
  await page.goto("/admin/entrar");
  await page.getByLabel("E-mail", { exact: true }).focus();
  await page.keyboard.type(staff.email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(staff.tempPassword);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/admin\/seguranca$/);

  await page.getByLabel("Senha provisória", { exact: true }).focus();
  await page.keyboard.type(staff.tempPassword);
  await page.keyboard.press("Tab");
  await page.keyboard.type(NEW_PASSWORD);
  await page.keyboard.press("Tab");
  await page.keyboard.type(NEW_PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Ative o app autenticador" })).toBeVisible();
});
