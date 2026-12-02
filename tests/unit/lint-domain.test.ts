import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Prova que as regras de pureza do domain/ realmente MORDEM (I5 da revisão final): o `no-restricted-*`
// só vale se cada violação abaixo for de fato recusada pelo eslint.config.mjs do projeto.
const eslint = new ESLint({ cwd: process.cwd() });

async function errors(code: string, filePath = "src/modules/x/domain/bad.ts") {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter((m) => m.severity === 2).map((m) => m.ruleId);
}

describe("eslint: domain/ é puro", () => {
  it.each([
    ["new Date() sem argumento", "export const t = new Date();"],
    ["Date.now()", "export const t = Date.now();"],
    ["Date() como função", "export const t = Date();"],
    ["Math.random()", "export const r = Math.random();"],
    [
      "systemClock pelo módulo do relógio",
      'import { systemClock } from "@/shared/time/clock";\nexport const t = systemClock.now();',
    ],
    [
      "systemClock pelo índice de time",
      'import { systemClock } from "@/shared/time";\nexport const t = systemClock.now();',
    ],
    [
      "variáveis de ambiente",
      'import { env } from "@/shared/env";\nexport const u = env.DATABASE_URL;',
    ],
    [
      "schema de env",
      'import { parseEnv } from "@/shared/env-schema";\nexport const e = parseEnv;',
    ],
    ["node:fs", 'import fs from "node:fs";\nexport const f = fs;'],
    ["fs sem prefixo", 'import { readFileSync } from "fs";\nexport const f = readFileSync;'],
    ["banco", 'import { db } from "@/shared/db/client";\nexport const d = db;'],
    ["next", 'import { NextResponse } from "next/server";\nexport const n = NextResponse;'],
    ["infra de outro módulo", 'import { x } from "@/modules/y/infra/z";\nexport const v = x;'],
    ["better-auth", 'import { betterAuth } from "better-auth";\nexport const a = betterAuth;'],
  ])("recusa %s", async (_name, code) => {
    expect((await errors(code)).length).toBeGreaterThan(0);
  });

  it("aceita o que o domínio pode usar: datas com argumento, utilitários de tempo e tipos", async () => {
    const ok = [
      'import { addDays } from "@/shared/time";',
      'import type { PriceRule } from "@/modules/pricing";',
      'export const a = addDays("2027-01-01", 1);',
      'export const d = new Date("2027-01-01T00:00:00Z");',
    ].join("\n");
    expect(await errors(ok)).toEqual([]);
  });
});

describe("eslint: app/ e components/ não tocam o banco nem o interior dos módulos (02, 2.2)", () => {
  it.each([
    [
      "cliente do banco em rota",
      'import { db } from "@/shared/db/client";\nexport const d = db;',
      "src/app/x/route.ts",
    ],
    [
      "schema do banco em rota",
      'import { user } from "@/shared/db/schema";\nexport const u = user;',
      "src/app/x/route.ts",
    ],
    [
      "índice do banco em rota",
      'import { db } from "@/shared/db";\nexport const d = db;',
      "src/app/x/route.ts",
    ],
    [
      "banco em componente",
      'import { db } from "@/shared/db/client";\nexport const d = db;',
      "src/components/x.tsx",
    ],
    [
      "application de um módulo",
      'import { x } from "@/modules/clients/application/complete-profile";\nexport const v = x;',
      "src/app/x/route.ts",
    ],
    [
      "infra de um módulo",
      'import { x } from "@/modules/clients/infra/client-repo";\nexport const v = x;',
      "src/app/x/route.ts",
    ],
  ])("recusa %s", async (_nome, code, file) => {
    expect(await errors(code, file)).toContain("no-restricted-imports");
  });

  it("aceita o índice do módulo e o ponto de entrada do servidor", async () => {
    expect(
      await errors(
        'import { ProfileInput } from "@/modules/clients";\nimport { withRoute } from "@/server/route";\nexport const v = [ProfileInput, withRoute];',
        "src/app/x/route.ts",
      ),
    ).toEqual([]);
  });
});
