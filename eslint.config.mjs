import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";
import prettier from "eslint-config-prettier/flat";

// Convenção que torna as fronteiras verificáveis: DENTRO de um módulo os imports são
// relativos (./x, ../domain/x); ENTRE módulos só se usa o alias `@/modules/<m>` (index.ts).
const msgDomain =
  "domain/ é puro: não importa application, infra, banco, next nem react (02, 2.2).";
const domainRestrictions = {
  paths: [
    { name: "next", message: msgDomain },
    { name: "react", message: msgDomain },
    { name: "react-dom", message: msgDomain },
    { name: "pg", message: msgDomain },
    { name: "drizzle-orm", message: msgDomain },
    { name: "better-auth", message: msgDomain },
    // Entrada/saída e relógio: só a borda (application/infra) conhece.
    ...["fs", "path", "os", "child_process", "http", "https", "net"].map((name) => ({
      name,
      message: msgDomain,
    })),
    { name: "@/shared/time", importNames: ["systemClock"], message: msgDomain },
  ],
  patterns: [
    {
      group: [
        "next/*",
        "react/*",
        "react-dom/*",
        "drizzle-orm/*",
        "better-auth/*",
        "@better-auth/*",
        "node:*",
      ],
      message: msgDomain,
    },
    {
      group: ["@/shared/env", "@/shared/env-schema", "@/shared/time/clock", "server-only"],
      message: msgDomain,
    },
    { group: ["@/shared/db", "@/shared/db/*"], message: msgDomain },
    { group: ["**/application", "**/application/*", "**/infra", "**/infra/*"], message: msgDomain },
  ],
};
const crossModule = {
  group: [
    "@/modules/*/domain",
    "@/modules/*/domain/*",
    "@/modules/*/application",
    "@/modules/*/application/*",
    "@/modules/*/infra",
    "@/modules/*/infra/*",
    "../../*/domain/**",
    "../../*/application/**",
    "../../*/infra/**",
  ],
  message: "Entre módulos só pelo index.ts: import de '@/modules/<modulo>' (02, 2.2).",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    ".superpowers/**",
  ]),
  {
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-expect-error": "allow-with-description",
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-check": false,
        },
      ],
      "react/no-danger": "error",
    },
  },
  {
    files: ["src/modules/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [crossModule] }] },
  },
  {
    files: ["src/modules/*/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { ...domainRestrictions, patterns: [...domainRestrictions.patterns, crossModule] },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "domain/ não lê o relógio: receba `now` por parâmetro.",
        },
        {
          selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
          message: "domain/ não lê o relógio: receba `now` por parâmetro.",
        },
        {
          selector: "CallExpression[callee.name='Date']",
          message: "domain/ não lê o relógio: receba `now` por parâmetro.",
        },
        {
          selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
          message: "domain/ é determinístico: nada de Math.random().",
        },
      ],
    },
  },
  {
    files: ["src/app/**/*.{ts,tsx}", "src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/modules/*/domain",
                "@/modules/*/domain/*",
                "@/modules/*/application",
                "@/modules/*/application/*",
                "@/modules/*/infra",
                "@/modules/*/infra/*",
              ],
              message: "app/ e components/ usam o módulo só pelo index.ts (02, 2.2).",
            },
            {
              group: ["@/shared/db", "@/shared/db/*"],
              message:
                "app/ e components/ nunca acessam o banco: leitura e escrita passam pelo módulo (02, 2.2).",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
