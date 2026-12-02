import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Testes de integração usam Postgres real (porta 54329). O globalSetup recria o schema e migra.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // O pacote `server-only` lança fora do runtime do Next; em teste vira um módulo vazio.
      "server-only": fileURLToPath(new URL("./tests/helpers/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/integration/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
