import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Testes de integração usam Postgres real (porta 54329). O globalSetup recria o schema e migra.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    globalSetup: ["tests/integration/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
