import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, readLoginCode, test } from "./support";

test.use({ colorScheme: "light" });

async function askCode(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("Seu e-mail").fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
  await expect(page.getByLabel("Código de 6 dígitos")).toBeVisible();
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

test("primeiro acesso: e-mail, código, cadastro e perfil; sair volta ao login", async ({
  page,
  email,
}) => {
  await askCode(page, email);
  await expect(page.getByText(/d\*{4}@|e\*{4}@/)).toBeVisible(); // e-mail mascarado
  await page.getByLabel("Código de 6 dígitos").fill(await readLoginCode(email));

  await expect(page).toHaveURL(/\/cadastro$/);
  await page.getByLabel("Nome").fill("Cliente de Teste");
  await page.getByLabel("WhatsApp").fill("11912345678");
  await expect(page.getByLabel("WhatsApp")).toHaveValue("(11) 91234-5678");
  await expect(page.getByLabel(/Quero receber novidades/)).not.toBeChecked();
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page).toHaveURL(/\/perfil$/);
  await expect(page.getByTestId("profile-name")).toHaveText("Cliente de Teste");

  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto("/perfil");
  await expect(page).toHaveURL(/\/entrar$/);
});

test("quem já completou o cadastro entra direto no perfil", async ({ page, email }) => {
  await askCode(page, email);
  await page.getByLabel("Código de 6 dígitos").fill(await readLoginCode(email));
  await expect(page).toHaveURL(/\/cadastro$/);
  await page.getByLabel("Nome").fill("Cliente Dois");
  await page.getByLabel("WhatsApp").fill("21987654321");
  await page.getByLabel(/Li e aceito/).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page).toHaveURL(/\/perfil$/);
  await page.context().clearCookies();

  await askCode(page, email);
  await page.getByLabel("Código de 6 dígitos").fill(await readLoginCode(email));
  await expect(page).toHaveURL(/\/perfil$/);
  await expect(page.getByTestId("profile-name")).toHaveText("Cliente Dois");
});

test("código errado mostra quantas tentativas restam", async ({ page, email }) => {
  await askCode(page, email);
  const right = await readLoginCode(email);
  const wrong = right === "000000" ? "111111" : "000000";
  await page.getByLabel("Código de 6 dígitos").fill(wrong);
  await expect(page.locator("#login-status")).toContainText(
    "Código incorreto. Você ainda tem 4 tentativas.",
  );
  await page.getByLabel("Código de 6 dígitos").fill(wrong);
  await expect(page.locator("#login-status")).toContainText("Você ainda tem 3 tentativas.");
});

test("sem sessão, /perfil e /cadastro mandam para o login", async ({ page }) => {
  await page.goto("/perfil");
  await expect(page).toHaveURL(/\/entrar$/);
  await page.goto("/cadastro");
  await expect(page).toHaveURL(/\/entrar$/);
});

test("cadastro: validação mostra o erro em texto, ligado ao campo", async ({ page, email }) => {
  await askCode(page, email);
  await page.getByLabel("Código de 6 dígitos").fill(await readLoginCode(email));
  await expect(page).toHaveURL(/\/cadastro$/);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByLabel("Nome")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Aceite os termos de uso e a política de privacidade")).toBeVisible();
  await expect(page).toHaveURL(/\/cadastro$/);
});

test("modo de teste do captcha não carrega nenhum script de terceiros e não viola o CSP", async ({
  page,
  email,
}) => {
  const external: string[] = [];
  const violations: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).hostname !== "localhost") external.push(r.url());
  });
  page.on("console", (m) => {
    if (/content security policy/i.test(m.text())) violations.push(m.text());
  });
  await askCode(page, email);
  await page.getByLabel("Código de 6 dígitos").fill(await readLoginCode(email));
  await expect(page).toHaveURL(/\/cadastro$/);
  await page.goto("/cadastro"); // carga completa do documento, com a sessão já criada
  await page.waitForLoadState("networkidle");
  expect(external.filter((u) => u.includes("challenges.cloudflare.com"))).toEqual([]);
  expect(violations).toEqual([]);
});

test("campos com autocomplete e inputmode certos (06, 6.4) e fonte de 16px ou mais", async ({
  page,
  email,
}) => {
  await page.goto("/entrar");
  const emailField = page.getByLabel("Seu e-mail");
  await expect(emailField).toHaveAttribute("type", "email");
  await expect(emailField).toHaveAttribute("autocomplete", "email");
  await expect(emailField).toHaveAttribute("inputmode", "email");
  await expect(emailField).toHaveAttribute("autocapitalize", "off");
  await expect(emailField).toHaveAttribute("spellcheck", "false");
  await emailField.fill(email);
  await page.getByRole("button", { name: "Receber código" }).click();
  const code = page.getByLabel("Código de 6 dígitos");
  await expect(code).toHaveAttribute("autocomplete", "one-time-code");
  await expect(code).toHaveAttribute("inputmode", "numeric");
  await expect(code).toHaveAttribute("pattern", "[0-9]*");
  await expect(code).toHaveAttribute("maxlength", "6");

  await code.fill(await readLoginCode(email));
  await expect(page).toHaveURL(/\/cadastro$/);
  const name = page.getByLabel("Nome");
  await expect(name).toHaveAttribute("autocomplete", "name");
  await expect(name).toHaveAttribute("autocapitalize", "words");
  await expect(name).toHaveAttribute("maxlength", "80");
  const phone = page.getByLabel("WhatsApp");
  await expect(phone).toHaveAttribute("type", "tel");
  await expect(phone).toHaveAttribute("autocomplete", "tel-national");
  for (const field of [name, phone]) {
    const size = await field.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(size).toBeGreaterThanOrEqual(16);
  }
});

test("axe: sem violações em /entrar (e-mail e código) e em /cadastro, tema claro", async ({
  page,
  email,
}) => {
  await page.goto("/entrar");
  await expectNoAxeViolations(page);
  await askCode(page, email);
  await expectNoAxeViolations(page);
  await page.getByLabel("Código de 6 dígitos").fill(await readLoginCode(email));
  await expect(page).toHaveURL(/\/cadastro$/);
  await expectNoAxeViolations(page);
  await page.getByRole("button", { name: "Continuar" }).click(); // estado de erro também
  await expect(page.locator("#name-error")).toBeVisible();
  await expectNoAxeViolations(page);
});

test("o fluxo completo só pelo teclado", async ({ page, email }) => {
  await page.goto("/entrar");
  await page.getByLabel("Seu e-mail").focus();
  await page.keyboard.type(email);
  await page.keyboard.press("Enter");
  const code = page.getByLabel("Código de 6 dígitos");
  await expect(code).toBeFocused();
  await page.keyboard.type(await readLoginCode(email));

  await expect(page).toHaveURL(/\/cadastro$/);
  await page.getByLabel("Nome").focus();
  await page.keyboard.type("Cliente Teclado");
  await page.keyboard.press("Tab");
  await page.keyboard.type("11912345678");
  await page.keyboard.press("Tab"); // termos
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab"); // link dos termos
  await page.keyboard.press("Tab"); // link da política de privacidade
  await page.keyboard.press("Tab"); // promoções (fica desmarcada)
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Continuar" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/perfil$/);
  await expect(page.getByTestId("profile-name")).toHaveText("Cliente Teclado");
});
