import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Testes de integração usam Postgres real (porta 54329). A Task 12 acrescenta o setup do banco.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
