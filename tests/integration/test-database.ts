export const DEFAULT_TEST_URL = "postgres://postgres@127.0.0.1:54329/barbearia_test";

/** O setup recria o schema inteiro: só roda em banco local cujo nome termina em `_test`. */
export function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL ?? DEFAULT_TEST_URL;
  const parsed = new URL(url);
  const local = ["localhost", "127.0.0.1"].includes(parsed.hostname);
  const dbName = parsed.pathname.replace(/^\//, "");
  if (!local || !dbName.endsWith("_test")) {
    throw new Error(
      "Testes de integração só rodam em banco local com nome terminando em _test (recriam o schema).",
    );
  }
  return url;
}
