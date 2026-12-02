import { defineConfig, devices } from "@playwright/test";
import { APP_URL, PORT, serverEnv } from "./tests/e2e/env";

// Na nuvem o Chromium já vem instalado: exporte PLAYWRIGHT_CHROMIUM_PATH com o caminho do binário.
// No CI, `playwright install` baixa o navegador e a variável fica vazia.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: APP_URL,
    trace: "off",
    launchOptions: { executablePath },
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    // Build de produção; o servidor sobe com NODE_ENV=test para usar e-mail em arquivo, Redis em
    // memória e captcha simulado (o ambiente de produção recusa os três). Cookies, CSP e demais
    // controles são os mesmos.
    command: `pnpm build && NODE_ENV=test pnpm start -p ${PORT}`,
    url: APP_URL,
    env: serverEnv(),
    timeout: 240_000,
    reuseExistingServer: false,
  },
});
