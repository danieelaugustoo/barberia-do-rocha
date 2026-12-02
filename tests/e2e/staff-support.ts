import { hashPassword } from "better-auth/crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { BrowserContext, Page } from "@playwright/test";
import { createStaffUser } from "@/modules/auth/application/staff-bootstrap";
import * as schema from "@/shared/db/schema";
import { totp } from "../helpers/totp";
import { E2E_DATABASE_URL } from "./env";
import { expect } from "./support";

let pool: Pool | undefined;
const getPool = () => (pool ??= new Pool({ connectionString: E2E_DATABASE_URL, max: 2 }));

export const NEW_PASSWORD = "uma frase longa e so minha 2027";

/** Cria um funcionário como a CLI faz (`createStaffUser`) e devolve e-mail e senha provisória. */
export async function createStaff(role: "ADMIN" | "BARBER" = "ADMIN") {
  const email = `staff-${randomUUID().slice(0, 8)}@example.com`;
  const { userId, bootstrapPassword } = await createStaffUser(
    {
      db: drizzle(getPool(), { schema }),
      hashPassword,
      random: (n) => new Uint8Array(randomBytes(n)),
      hmacSecret: "e2e-ip-hash-".padEnd(40, "y"),
    },
    { email, name: "Funcionário E2E", role },
  );
  return { userId, email, tempPassword: bootstrapPassword, role };
}

/** SQL direto no banco do E2E (para "viajar no tempo" nas sessões sem mexer no relógio do servidor). */
export async function sql(text: string, params: unknown[] = []) {
  return getPool().query(text, params);
}

/** Autenticador virtual do Chromium (WebAuthn), com chave residente: passkey sem digitar e-mail. */
export async function addVirtualAuthenticator(context: BrowserContext, page: Page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

export async function passwordLogin(page: Page, email: string, password: string) {
  await page.goto("/admin/entrar");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Continuar" }).click();
}

/** Código do app autenticador de agora (ou de um passo adiante, para não repetir o já usado). */
export const code = (secret: string, stepsAhead = 0) =>
  totp(secret, Date.now() + stepsAhead * 30_000);

/**
 * Conclui a inscrição pela tela: troca a senha, ativa o app e cadastra a passkey. Devolve o
 * segredo do app e os códigos de recuperação. Deixa a pessoa logada na tela "Tudo pronto".
 */
export async function enroll(
  page: Page,
  context: BrowserContext,
  staff: { email: string; tempPassword: string },
  opts: { alreadyLoggedIn?: boolean } = {},
) {
  await addVirtualAuthenticator(context, page);
  if (opts.alreadyLoggedIn) await page.goto("/admin/seguranca");
  else {
    await passwordLogin(page, staff.email, staff.tempPassword);
    await expect(page).toHaveURL(/\/admin\/seguranca$/);
  }

  await page.getByLabel("Senha provisória", { exact: true }).fill(staff.tempPassword);
  await page.getByLabel("Nova senha", { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel("Repita a nova senha").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Trocar senha" }).click();

  await expect(page.getByRole("heading", { name: "Ative o app autenticador" })).toBeVisible();
  await page.getByLabel("Sua senha").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Gerar código de configuração" }).click();
  const secret = (await page.getByTestId("totp-secret").textContent())?.trim() ?? "";
  const recoveryCodes = await page.getByTestId("recovery-codes").locator("li").allTextContents();
  await page.getByLabel("Guardei os códigos de recuperação").check();
  await page.getByLabel("Código de 6 dígitos do app").fill(code(secret));

  await expect(page.getByRole("heading", { name: "Cadastre uma passkey" })).toBeVisible();
  await page.getByRole("button", { name: "Cadastrar passkey" }).click();
  await expect(page.getByTestId("enrolled")).toBeVisible();
  return { secret, recoveryCodes: recoveryCodes.map((c) => c.trim()) };
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page).toHaveURL(/\/admin\/entrar$/);
}
