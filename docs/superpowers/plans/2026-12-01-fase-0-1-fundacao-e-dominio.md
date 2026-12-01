# Fases 0 e 1: Fundação, banco e domínio. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deixar o projeto Next.js de pé com CI, segurança de base e todas as regras de negócio implementadas como funções puras testadas, mais o schema do banco com as constraints que garantem a integridade.

**Architecture:** Monólito modular em Next.js (App Router). Nesta etapa só existem `src/shared/` (tempo, dinheiro, env, erros, db) e as camadas `domain/` dos módulos (`calendar`, `pricing`, `subscriptions`, `scheduling`), sem I/O, recebendo `now` por parâmetro. O banco é Postgres com Drizzle; as constraints que o Drizzle não expressa vão em SQL manual.

**Tech Stack:** Next.js (App Router) + React + TypeScript strict, pnpm, Tailwind, Vitest, Playwright, date-fns + @date-fns/tz, Zod, Drizzle ORM + drizzle-kit, node-postgres (`pg`), Better Auth (só para gerar o schema), PostgreSQL 16+.

**Spec:** `docs/especificacao.md`, `docs/especificacao/01-regras-de-negocio.md`, `02-arquitetura.md`, `03-banco-de-dados.md`, `05-autenticacao-e-seguranca.md` (5.10), `09-qualidade-e-testes.md`.

## Global Constraints

- Fuso único `America/Sao_Paulo`; instantes gravados em UTC; **toda regra de calendário usa a data local do início do atendimento**; nunca offset fixo `-03:00`.
- Datas locais como string `YYYY-MM-DD`; horas locais como `HH:mm`; instantes como `Date`.
- Dinheiro em centavos (inteiro). `formatBRL(2500)` → `"R$ 25,00"` (o `Intl` usa espaço não separável: `"R$ 25,00"`).
- `domain/` não importa `application`, `infra`, `next`, `react` nem o banco; não chama `Date.now()` nem `new Date()` sem argumento.
- Valores padrão de `settings` (03, 3.3): duração 50, passo 50, antecedência mínima 120 min, máximo 30 dias, cancelar 5h antes / mais cedo que 08:00 / então até 22:00 da véspera, 2 por semana, 1 por dia, plano 8500 com 4 créditos e pagamento até o dia 10, `closed_weekdays = {0}`, alerta de faltas 2 em 90 dias, correção em até 7 dias, retenção de 12 meses.
- TypeScript `strict` + `noUncheckedIndexedAccess`; sem `any`; sem `@ts-ignore`; `react/no-danger` como erro.
- Dependência fora de 02 (2.1) exige aprovação do dono.
- Testes nunca tocam rede externa nem banco de produção. Dados de teste sempre falsos (`@example.com`).
- Commits de uma linha no formato `tipo: descrição`, **sem `Co-Authored-By` nem link de sessão**; push direto na `main` com lint, typecheck e testes verdes antes.
- Cobertura de 100% (linhas e branches) em `src/modules/*/domain/**`.

## Review Focus

1. **Atendimento perto da meia-noite em UTC:** 31/12 às 23:00 locais é 02:00 UTC de 01/01. Mês, semana, dia e regra de preço têm de usar a data local. Teste na Task 7 (`quote` caso 7) e na Task 10 (`weekRange` com instante de domingo 21:30 local).
2. **Fronteira da semana:** segunda 00:00 local é domingo 03:00 UTC. Um atendimento no domingo 23:00 local e outro na segunda 09:00 local caem em semanas diferentes. Teste na Task 10.
3. **Período que não comporta um atendimento inteiro, e bloqueio parcial cortando um horário:** 9h–12h com 50 min dá 9:00, 9:50 e 10:40; um bloqueio 10:00–10:30 remove só o 9:50. Teste na Task 9.
4. **Feriado no domingo com exceção "Trabalhar neste feriado":** continua fechado, porque o domingo é fechado por `closed_weekdays`. Teste na Task 6.
5. **Configuração de preço quebrada:** sem regra padrão ativa, `quote` deve falhar com `PRICE_RULE_MISSING`, nunca devolver preço 0. Empate de prioridade: vale a de `createdAt` mais recente. Teste na Task 7.

## Decisões técnicas deste plano (aprovar antes de executar)

| # | Decisão | Alternativa descartada |
|---|---|---|
| D1 | **CSP com nonce em todas as páginas**, o que exige renderização dinâmica. A landing deixa de ser "estática + revalidação" (06, 6.1) e passa a dinâmica com cache de dados de 1h. A Task 4 atualiza a especificação | CSP com `unsafe-inline`: proibido por 5.10. Hashes de script: frágil com o Next |
| D2 | Ids das tabelas do Better Auth: configurar geração de UUID se a versão em uso suportar (conferir a opção atual na documentação). Se não suportar, `user.id` fica `text` e as FKs para `user` também. Registrar no ADR-008 | Tabela de usuário própria, fora do Better Auth: duplicaria a gestão de sessão |
| D3 | Banco de teste na nuvem: `scripts/test-db.sh` cria um Postgres local em `.pgdata/` (ignorado pelo git) na porta 54329, com os binários de `/usr/lib/postgresql/*/bin`. Localmente, `docker compose` na mesma porta | Testcontainers: o Docker não roda na nuvem |
| D4 | `canActivatePeriod` bloqueia o mês só se **todos** os dias do mês resolvem para regra com `planAllowed = false` (dezembro). Uma regra que bloqueia só alguns dias faz apenas aqueles dias saírem avulsos via `quote` | Checar só o dia 1: um feriado prolongado no dia 1 bloquearia o mês inteiro |
| D5 | Os papéis do banco (`app_migrator`, `app_runtime`, `app_readonly`) são criados uma vez por ambiente pelo dono, com `db/roles.sql` (sem senha no arquivo). As migrations só fazem `GRANT` | Criar papéis na migration: exigiria senha no repositório |

## Quem faz o quê

| Task | Implementa | Roda testes | Revisa |
|---|---|---|---|
| 1–5 (fase 0) | Sonnet | `test-runner` | Opus, no fim da fase 0 |
| 6–11 (domínio) | Sonnet (TDD estrito: o teste da tabela 1.10 primeiro) | `test-runner` | Opus, no fim da fase 1 |
| 12–13 (banco) | Sonnet | `test-runner` (integração com Postgres) | Opus, no fim da fase 1 |
| Fim da fase 1 | — | `test-runner` (suíte completa + cobertura) | Opus: `superpowers:requesting-code-review` + `superpowers:verification-before-completion` |

## Estrutura de arquivos

```
.github/workflows/ci.yml, codeql.yml        .github/dependabot.yml
docs/adr/ADR-001..008-*.md                  docs/seguranca/modelo-de-ameacas.md
db/roles.sql                                db/migrations/                db/seed/base.ts, dev.ts
scripts/test-db.sh                          docker-compose.yml            drizzle.config.ts
src/middleware.ts                           src/shared/security/headers.ts
src/shared/time/index.ts                    src/shared/time/clock.ts
src/shared/money/index.ts                   src/shared/env.ts             src/shared/errors/index.ts
src/shared/db/client.ts                     src/shared/db/schema/{auth,scheduling,pricing,subscriptions,support,index}.ts
src/modules/calendar/domain/{holidays,day-status}.ts
src/modules/pricing/domain/{types,quote}.ts
src/modules/subscriptions/domain/{types,credits,conversions}.ts
src/modules/scheduling/domain/{types,availability,limits,cancellation,lifecycle}.ts
src/modules/<m>/index.ts                    (API pública de cada módulo)
tests/unit/**  (espelha src)                tests/integration/{setup.ts,db/*.test.ts}   tests/e2e/smoke.spec.ts
```

---

## FASE 0: Fundação

### Task 1: Projeto base, lint e ADRs

**Files:**
- Create: projeto via `create-next-app`, `tsconfig.json` (ajuste), `eslint.config.mjs`, `.prettierrc`, `.gitignore`, `.env.example`, `docs/adr/ADR-001-stack.md` … `ADR-008-drizzle-e-ids.md`, `docs/seguranca/modelo-de-ameacas.md`
- Modify: `package.json` (scripts)

**Interfaces:**
- Produces: scripts `pnpm lint`, `pnpm typecheck` (`tsc --noEmit`), `pnpm test` (Vitest, Task 2), `pnpm test:int`, `pnpm test:e2e`, `pnpm build`, `pnpm db:generate`, `pnpm db:migrate`; alias `@/*` → `src/*`.

- [ ] **Step 1:** Rodar `git status` e `ls` (regra do CLAUDE.md). Depois, na raiz do repositório:
  `pnpm create next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm --no-turbopack`. Se ele recusar a pasta por já ter arquivos, gere numa pasta temporária no scratchpad e mova o conteúdo, sem sobrescrever `CLAUDE.md`, `docs/` e `.claude/`.
- [ ] **Step 2:** `tsconfig.json`: `"strict": true`, `"noUncheckedIndexedAccess": true`, `"noImplicitOverride": true`.
- [ ] **Step 3:** `eslint.config.mjs`:
  - `@typescript-eslint/no-explicit-any: error`, `@typescript-eslint/ban-ts-comment` (permitir só `ts-expect-error` com descrição), `react/no-danger: error`, `jsx-a11y` recomendado;
  - **`eslint-plugin-boundaries`**: `domain` não pode importar `application`, `infra`, `next*`, `react*`, `@/shared/db*`; `app` não pode importar `**/infra/**`; entre módulos, só pelo `index.ts`;
  - `no-restricted-syntax` em `src/modules/*/domain/**` proibindo `new Date()` sem argumentos e `Date.now()`.
- [ ] **Step 4:** Prettier; `.gitignore` com `.env*` (exceto `.env.example`), `.pgdata/`, `playwright-report/`, `coverage/`; `.env.example` só com os nomes de 10 (10.2).
- [ ] **Step 5:** ADRs 001–008 (formato: contexto, decisão, alternativas descartadas, consequências), copiando a tabela 2.5 de `02-arquitetura.md`. ADR-008 registra a decisão D2. `docs/seguranca/modelo-de-ameacas.md` com a tabela de 5.6.
- [ ] **Step 6: Verificar.** `pnpm lint && pnpm typecheck && pnpm build`. Esperado: tudo verde. Criar um arquivo temporário `src/modules/x/domain/bad.ts` com `import { NextResponse } from "next/server"` e confirmar que `pnpm lint` **falha** por boundaries; apagar o arquivo.
- [ ] **Step 7: Commit e push.** `git add` dos arquivos criados (nunca `git add .`) → `chore: projeto base com lint, ts estrito e ADRs` → `git push origin main`.

### Task 2: Vitest, relógio, tempo e dinheiro

**Files:**
- Create: `vitest.config.ts`, `src/shared/time/clock.ts`, `src/shared/time/index.ts`, `src/shared/money/index.ts`, `tests/unit/shared/time.test.ts`, `tests/unit/shared/money.test.ts`

**Interfaces:**
- Produces (`@/shared/time`):
  - `APP_TZ = "America/Sao_Paulo"`;
  - `interface Clock { now(): Date }`, `systemClock: Clock`, `fixedClock(iso: string): Clock`;
  - `toLocalDate(instant: Date): string` (`YYYY-MM-DD`), `toLocalTime(instant: Date): string` (`HH:mm`);
  - `localToUtc(date: string, time: string): Date`;
  - `addDays(date: string, n: number): string`, `weekdayOf(date: string): number` (0 = domingo);
  - `diffMinutes(a: Date, b: Date): number`;
  - `formatDateLong(instant: Date): string` (`"sexta, 15 de janeiro"`), `formatTime(instant: Date): string`.
- Produces (`@/shared/money`): `formatBRL(cents: number): string`.

- [ ] **Step 1: Teste que falha.** `vitest.config.ts` com `coverage` (v8), `include: ["tests/unit/**/*.test.ts"]`, threshold de 100% para `src/modules/*/domain/**`.

```ts
it("converte instante UTC para data e hora locais", () => {
  expect(toLocalDate(new Date("2027-01-01T02:00:00Z"))).toBe("2026-12-31");
  expect(toLocalTime(new Date("2027-01-01T02:00:00Z"))).toBe("23:00");
});
it("converte data e hora locais para UTC", () => {
  expect(localToUtc("2027-01-15", "09:00").toISOString()).toBe("2027-01-15T12:00:00.000Z");
});
it("dia da semana e soma de dias", () => {
  expect(weekdayOf("2027-03-28")).toBe(0);            // domingo de Páscoa
  expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
});
it("formata em pt-BR no fuso de SP", () => {
  expect(formatDateLong(new Date("2027-01-15T12:00:00Z"))).toBe("sexta, 15 de janeiro");
  expect(formatTime(new Date("2027-01-15T12:00:00Z"))).toBe("09:00");
});
it("relógio fixo", () => { expect(fixedClock("2027-01-15T12:00:00Z").now().toISOString()).toBe("2027-01-15T12:00:00.000Z"); });
it("formata dinheiro", () => {
  expect(formatBRL(2500)).toBe("R$ 25,00");
  expect(formatBRL(0)).toBe("R$ 0,00");
});
```
- [ ] **Step 2:** `pnpm test` → FAIL (módulos não existem).
- [ ] **Step 3:** Implementar com `date-fns` + `@date-fns/tz` (`TZDate`, `tz(APP_TZ)`); nada de `getHours()` do fuso do processo. `formatDateLong`: `format(..., "EEEE, d 'de' MMMM", { locale: ptBR })`, retirando o sufixo "-feira" (`"sexta-feira"` → `"sexta"`).
- [ ] **Step 4:** `pnpm test` → PASS (rodar pelo `test-runner`). Rodar também com `TZ=Asia/Tokyo pnpm test` → PASS (prova que não depende do fuso da máquina).
- [ ] **Step 5:** Commit `feat: utilitários de tempo e dinheiro no fuso de sp` e push.

### Task 3: Validação de variáveis de ambiente

**Files:**
- Create: `src/shared/env.ts`, `tests/unit/shared/env.test.ts`

**Interfaces:**
- Produces: `parseEnv(source: Record<string, string | undefined>): Env` (lança erro listando **só os nomes** das variáveis faltando ou inválidas, nunca os valores) e `env: Env` (resultado de `parseEnv(process.env)`, com `import "server-only"`). Nesta fase só `DATABASE_URL` é obrigatória; as demais de 10.2 entram como `optional()` e viram obrigatórias na fase em que forem usadas.

- [ ] **Step 1: Teste que falha.**

```ts
it("aceita ambiente válido", () => {
  expect(parseEnv({ DATABASE_URL: "postgres://u:p@localhost:54329/db", NODE_ENV: "test" }).DATABASE_URL).toContain("localhost");
});
it("recusa ambiente sem DATABASE_URL e não vaza valores", () => {
  expect(() => parseEnv({ NODE_ENV: "test", RESEND_API_KEY: "re_secret" })).toThrow(/DATABASE_URL/);
  try { parseEnv({ NODE_ENV: "test", RESEND_API_KEY: "re_secret" }); } catch (e) { expect(String(e)).not.toContain("re_secret"); }
});
```
- [ ] **Step 2:** FAIL. **Step 3:** Implementar com Zod. **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat: validação das variáveis de ambiente` e push.

### Task 4: Headers de segurança, CSP com nonce e smoke E2E

**Files:**
- Create: `src/shared/security/headers.ts`, `src/middleware.ts`, `tests/unit/shared/headers.test.ts`, `playwright.config.ts`, `tests/e2e/smoke.spec.ts`
- Modify: `next.config.ts` (`poweredByHeader: false`), `docs/especificacao/06-frontend.md` (linha da landing em 6.1, decisão D1)

**Interfaces:**
- Produces: `buildSecurityHeaders(nonce: string, opts: { isDev: boolean }): Record<string, string>`.

- [ ] **Step 1: Teste que falha.**

```ts
const h = buildSecurityHeaders("abc123", { isDev: false });
it("CSP com nonce e sem unsafe-inline em scripts", () => {
  expect(h["Content-Security-Policy"]).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
  expect(h["Content-Security-Policy"]).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  expect(h["Content-Security-Policy"]).toContain("object-src 'none'");
  expect(h["Content-Security-Policy"]).toContain("base-uri 'self'");
});
it("demais headers", () => {
  expect(h["Strict-Transport-Security"]).toBe("max-age=31536000; includeSubDomains");
  expect(h["X-Content-Type-Options"]).toBe("nosniff");
  expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["Permissions-Policy"]).toBe("camera=(), microphone=(), geolocation=()");
  expect(h["Cross-Origin-Opener-Policy"]).toBe("same-origin");
});
```
- [ ] **Step 2:** FAIL. **Step 3:** Implementar `buildSecurityHeaders` e o `middleware.ts` (gera o nonce com `crypto.randomUUID()` em base64, aplica os headers e repassa o nonce em `x-nonce`, seguindo o guia oficial de CSP do Next.js na versão instalada). Em dev, permitir `'unsafe-eval'` só em `script-src` se o Next exigir.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Playwright: `playwright.config.ts` com `webServer: pnpm build && pnpm start -p 3100`, projetos "Pixel 7" e "Desktop Chrome", `--trace off` por padrão. Smoke: `GET /` responde 200 e tem o header `Content-Security-Policy` com `nonce-`, e `x-powered-by` ausente.
- [ ] **Step 6:** `pnpm test && pnpm test:e2e` → PASS. Servidor de teste parado ao final.
- [ ] **Step 7:** Atualizar 06 (6.1): landing "Dinâmico (CSP com nonce); dados de preço e horário com cache de 1h".
- [ ] **Step 8:** Commit `sec: headers de segurança e csp com nonce` e push.

### Task 5: CI no GitHub Actions

**Files:**
- Create: `.github/workflows/ci.yml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`

- [ ] **Step 1:** `ci.yml` (push na `main`), com `permissions: contents: read` e **todas as actions fixadas por SHA** (conferir o SHA da versão estável atual de cada uma):
  - job `quality`: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`;
  - job `unit`: `pnpm test --coverage`;
  - job `integration`: `services: postgres:16` na porta 54329 e `pnpm test:int` (fica sem testes até a Task 12; `--passWithNoTests`);
  - job `e2e`: `pnpm exec playwright install --with-deps chromium` e `pnpm test:e2e`;
  - job `security`: `pnpm audit --audit-level high` e gitleaks.
- [ ] **Step 2:** `codeql.yml` (javascript-typescript, semanal e em push) e `dependabot.yml` (npm e github-actions, semanal, agrupando patches).
- [ ] **Step 3:** Commit `chore: ci com lint, testes, auditoria e codeql` e push.
- [ ] **Step 4: Verificar.** `gh run list --repo danieelaugustoo/barberia-do-rocha --limit 3` e `gh run watch <id>`. Esperado: todos os jobs verdes. Se algum falhar, corrigir antes de seguir. Avisar o dono para ativar a proteção da `main` contra force-push.

**Fim da fase 0:** Opus revisa (`superpowers:requesting-code-review`) as Tasks 1–5.

---

## FASE 1: Domínio (funções puras)

Todas as tasks desta fase seguem o mesmo ciclo: **escrever os testes da tabela → ver falhar → implementar → ver passar com 100% de cobertura do arquivo → commit e push.** Os testes usam `it.each` com as linhas da tabela 1.10 de `01-regras-de-negocio.md`, citando o número do caso no nome (`"caso 7: ..."`).

Fábricas de teste compartilhadas em `tests/unit/fixtures.ts`:
- `rule(overrides)`, com padrão `{ id: "r-default", priceCents: 2500, planAllowed: true, priority: 0, startsOn: null, endsOn: null, recurringMonth: null, active: true, createdAt: new Date("2026-01-01T00:00:00Z") }`;
- `DEFAULT_RULES = [rule(), rule({ id: "r-dez", priceCents: 3500, planAllowed: false, priority: 10, recurringMonth: 12 })]`;
- `period(overrides)`, com padrão `{ id: "p1", month: "2027-01-01", status: "PAID", creditsTotal: 4, creditsUsed: 0 }`;
- `SETTINGS`, com os valores padrão de Global Constraints.

### Task 6: Calendário (feriados de SP capital e dia fechado)

**Files:**
- Create: `src/modules/calendar/domain/holidays.ts`, `src/modules/calendar/domain/day-status.ts`, `src/modules/calendar/index.ts`, `tests/unit/calendar/holidays.test.ts`, `tests/unit/calendar/day-status.test.ts`

**Interfaces:**
- Produces:
  - `type CalendarEffect = "CLOSE" | "WARN" | "REMINDER"`;
  - `type CalendarEntry = { date: string; name: string; effect: CalendarEffect; scope: "NACIONAL" | "ESTADUAL" | "MUNICIPAL" | "COMEMORATIVA" }`;
  - `easterSunday(year: number): string`;
  - `holidaysForYear(year: number): CalendarEntry[]` (ordenado por data);
  - `type CalendarOverride = { date: string; kind: "CLOSE_DAY" | "OPEN_HOLIDAY"; reason: string }`;
  - `dayStatus(date: string, overrides: CalendarOverride[], closedWeekdays: number[]): { closed: boolean; reason: string | null; warnings: string[]; reminders: string[] }`.

- [ ] **Step 1: Testes que falham.** Tabela de referência de 2026 a 2035 (conferida com o calendário publicado):

```ts
const REF = [
  { year: 2026, easter: "2026-04-05", carnivalTue: "2026-02-17", goodFriday: "2026-04-03", corpusChristi: "2026-06-04", mothersDay: "2026-05-10", fathersDay: "2026-08-09" },
  { year: 2027, easter: "2027-03-28", carnivalTue: "2027-02-09", goodFriday: "2027-03-26", corpusChristi: "2027-05-27", mothersDay: "2027-05-09", fathersDay: "2027-08-08" },
  { year: 2028, easter: "2028-04-16", carnivalTue: "2028-02-29", goodFriday: "2028-04-14", corpusChristi: "2028-06-15", mothersDay: "2028-05-14", fathersDay: "2028-08-13" },
  { year: 2029, easter: "2029-04-01", carnivalTue: "2029-02-13", goodFriday: "2029-03-30", corpusChristi: "2029-05-31", mothersDay: "2029-05-13", fathersDay: "2029-08-12" },
  { year: 2030, easter: "2030-04-21", carnivalTue: "2030-03-05", goodFriday: "2030-04-19", corpusChristi: "2030-06-20", mothersDay: "2030-05-12", fathersDay: "2030-08-11" },
  { year: 2031, easter: "2031-04-13", carnivalTue: "2031-02-25", goodFriday: "2031-04-11", corpusChristi: "2031-06-12", mothersDay: "2031-05-11", fathersDay: "2031-08-10" },
  { year: 2032, easter: "2032-03-28", carnivalTue: "2032-02-10", goodFriday: "2032-03-26", corpusChristi: "2032-05-27", mothersDay: "2032-05-09", fathersDay: "2032-08-08" },
  { year: 2033, easter: "2033-04-17", carnivalTue: "2033-03-01", goodFriday: "2033-04-15", corpusChristi: "2033-06-16", mothersDay: "2033-05-08", fathersDay: "2033-08-14" },
  { year: 2034, easter: "2034-04-09", carnivalTue: "2034-02-21", goodFriday: "2034-04-07", corpusChristi: "2034-06-08", mothersDay: "2034-05-14", fathersDay: "2034-08-13" },
  { year: 2035, easter: "2035-03-25", carnivalTue: "2035-02-06", goodFriday: "2035-03-23", corpusChristi: "2035-05-24", mothersDay: "2035-05-13", fathersDay: "2035-08-12" },
];
it.each(REF)("Páscoa e datas móveis de $year", (r) => {
  expect(easterSunday(r.year)).toBe(r.easter);
  const byName = Object.fromEntries(holidaysForYear(r.year).map((e) => [e.name, e]));
  expect(byName["Carnaval (terça)"]).toMatchObject({ date: r.carnivalTue, effect: "WARN" });
  expect(byName["Sexta-feira Santa"]).toMatchObject({ date: r.goodFriday, effect: "CLOSE", scope: "NACIONAL" });
  expect(byName["Corpus Christi"]).toMatchObject({ date: r.corpusChristi, effect: "CLOSE", scope: "MUNICIPAL" });
  expect(byName["Dia das Mães"]).toMatchObject({ date: r.mothersDay, effect: "REMINDER" });
  expect(byName["Dia dos Pais"]).toMatchObject({ date: r.fathersDay, effect: "REMINDER" });
});
it("datas fixas de 2027 com efeito e escopo", () => {
  const close = holidaysForYear(2027).filter((e) => e.effect === "CLOSE").map((e) => e.date);
  expect(close).toEqual(expect.arrayContaining(["2027-01-01","2027-01-25","2027-04-21","2027-05-01","2027-07-09","2027-09-07","2027-10-12","2027-11-02","2027-11-15","2027-11-20","2027-12-25"]));
  const warn = holidaysForYear(2027).filter((e) => e.effect === "WARN").map((e) => e.date);
  expect(warn).toEqual(expect.arrayContaining(["2027-02-08","2027-02-09","2027-02-10","2027-12-24","2027-12-31"]));
});
```
`dayStatus` (casos 33–37 da tabela 1.10 e Review Focus 4):
```ts
it("domingo fecha", () => expect(dayStatus("2027-01-17", [], [0])).toMatchObject({ closed: true, reason: "domingo" }));
it("caso 34: Sexta-feira Santa fecha", () => expect(dayStatus("2027-03-26", [], [0])).toMatchObject({ closed: true, reason: "Sexta-feira Santa" }));
it("caso 35: Corpus Christi reaberto", () => expect(dayStatus("2028-06-15", [{ date: "2028-06-15", kind: "OPEN_HOLIDAY", reason: "x" }], [0]).closed).toBe(false));
it("caso 36: Carnaval só avisa", () => expect(dayStatus("2027-02-09", [], [0])).toMatchObject({ closed: false, warnings: ["Carnaval (terça)"] }));
it("caso 37: fechar dia comum", () => expect(dayStatus("2027-01-20", [{ date: "2027-01-20", kind: "CLOSE_DAY", reason: "Viagem" }], [0])).toMatchObject({ closed: true, reason: "Viagem" }));
it("Review Focus 4: 09/07/2028 é domingo; OPEN_HOLIDAY não reabre o domingo", () =>
  expect(dayStatus("2028-07-09", [{ date: "2028-07-09", kind: "OPEN_HOLIDAY", reason: "x" }], [0]).closed).toBe(true));
it("lembrete de Dia das Mães no sábado anterior", () => expect(dayStatus("2027-05-08", [], [0]).reminders).toEqual(["Dia das Mães"]));
```
- [ ] **Step 2:** FAIL.
- [ ] **Step 3:** Implementar:
  - `easterSunday` pelo algoritmo de Meeus/Jones/Butcher;
  - `holidaysForYear` a partir de três listas de regras: fixas, `easterOffset` (Carnaval segunda −48 e terça −47, Cinzas −46, Sexta-feira Santa −2, Corpus Christi +60) e `nthWeekday` (2º domingo de maio e de agosto), com nomes e escopos de 01 (1.9);
  - `dayStatus`: fechado se o dia da semana está em `closedWeekdays`, ou se há `CLOSE_DAY`, ou se há feriado `CLOSE` sem `OPEN_HOLIDAY`. O `reason` vem da exceção, do nome do feriado ou de `"domingo"`. `warnings` traz os nomes `WARN`; `reminders` traz os nomes `REMINDER` cuja data é o dia seguinte.
- [ ] **Step 4:** PASS, com 100% de cobertura dos dois arquivos.
- [ ] **Step 5:** Commit `feat: calendário de feriados de sp com datas móveis` e push.

### Task 7: Preço (`quote`) e erros de domínio

**Files:**
- Create: `src/shared/errors/index.ts`, `src/modules/pricing/domain/types.ts`, `src/modules/pricing/domain/plan.ts`, `src/modules/pricing/domain/quote.ts`, `src/modules/pricing/index.ts`, `tests/unit/pricing/plan.test.ts`, `tests/unit/pricing/quote.test.ts`

**Interfaces:**
- Produces (`@/shared/errors`):
  - `type ErrorCode` = todos os códigos de 04 (4.3) mais `"PRICE_RULE_MISSING"` e `"INVALID_TRANSITION"`;
  - `class DomainError extends Error { constructor(public code: ErrorCode, public meta?: Record<string, unknown>) }`.
- Produces (`pricing`):
  - `type PriceRule = { id: string; priceCents: number; planAllowed: boolean; priority: number; startsOn: string | null; endsOn: string | null; recurringMonth: number | null; active: boolean; createdAt: Date }`;
  - `resolvePriceRule(localDate: string, rules: PriceRule[]): PriceRule` (lança `PRICE_RULE_MISSING`);
  - `type SingleReason = "NO_PLAN" | "PLAN_NOT_ALLOWED_IN_PERIOD" | "PLAN_OVERDUE" | "NO_CREDITS_LEFT"`;
  - `type Quote = { kind: "PLAN_CREDIT"; priceCents: 0; priceRuleId: string; subscriptionPeriodId: string } | { kind: "SINGLE"; priceCents: number; priceRuleId: string; reason: SingleReason }`;
  - `type PlanPeriod = { id: string; month: string /* YYYY-MM-01 */; status: "AWAITING_PAYMENT" | "PAID" | "CANCELLED"; creditsTotal: number; creditsUsed: number }`;
  - `creditsUsable(period: PlanPeriod | null, localDate: string, dueDay: number): boolean` (PAID → true; AWAITING_PAYMENT → dia de `localDate` ≤ `dueDay`; demais → false);
  - `quote(input: { startsAt: Date; rules: PriceRule[]; period: PlanPeriod | null; planPaymentDueDay: number }): Quote`.
- **Direção das dependências:** `subscriptions` depende de `pricing`, nunca o contrário. Por isso `PlanPeriod` e `creditsUsable` moram em `pricing/domain/plan.ts` (crie esse arquivo nesta task, com teste em `tests/unit/pricing/plan.test.ts`), e `subscriptions` os reexporta.

- [ ] **Step 1: Testes que falham** (casos 1–10, 29 e 39 da tabela 1.10, mais o Review Focus 5):

```ts
const at = (local: string) => localToUtc(local.slice(0, 10), local.slice(11));
it.each([
  ["caso 1",  "2026-11-16 10:00", null,                                        { kind: "SINGLE", priceCents: 2500, reason: "NO_PLAN" }],
  ["caso 2",  "2026-12-15 10:00", null,                                        { kind: "SINGLE", priceCents: 3500, reason: "NO_PLAN" }],
  ["caso 3",  "2026-11-10 10:00", period({ month: "2026-11-01" }),             { kind: "PLAN_CREDIT", priceCents: 0 }],
  ["caso 4",  "2026-11-24 10:00", period({ month: "2026-11-01", creditsUsed: 4 }), { kind: "SINGLE", priceCents: 2500, reason: "NO_CREDITS_LEFT" }],
  ["caso 5",  "2026-12-10 10:00", period({ month: "2026-12-01" }),             { kind: "SINGLE", priceCents: 3500, reason: "PLAN_NOT_ALLOWED_IN_PERIOD" }],
  ["caso 7",  "2026-12-31 23:00", null,                                        { kind: "SINGLE", priceCents: 3500 }],
  ["caso 8",  "2027-01-08 10:00", period({ status: "AWAITING_PAYMENT" }),      { kind: "PLAN_CREDIT" }],
  ["caso 9",  "2027-01-10 18:00", period({ status: "AWAITING_PAYMENT" }),      { kind: "PLAN_CREDIT" }],
  ["caso 10", "2027-01-11 09:00", period({ status: "AWAITING_PAYMENT" }),      { kind: "SINGLE", priceCents: 2500, reason: "PLAN_OVERDUE" }],
])("%s", (_, local, p, expected) => {
  expect(quote({ startsAt: at(local), rules: DEFAULT_RULES, period: p, planPaymentDueDay: 10 })).toMatchObject(expected);
});
it("caso 6: vale a data do atendimento (sem dependência da data de criação)", () => { /* mesmo que o caso 2, documentando a regra */ });
it("caso 29: regra inativa é ignorada", () => { /* dezembro com r-dez active:false → 2500 */ });
it("caso 39: data específica com prioridade 20 vence dezembro", () => { /* rule({ id:"r-x", priceCents: 4000, priority: 20, startsOn:"2026-12-20", endsOn:"2026-12-22" }) → 4000 em 21/12 */ });
it("Review Focus 5: sem regra padrão ativa lança PRICE_RULE_MISSING", () => {
  expect(() => quote({ startsAt: at("2027-01-15 10:00"), rules: [], period: null, planPaymentDueDay: 10 })).toThrow(expect.objectContaining({ code: "PRICE_RULE_MISSING" }));
});
it("Review Focus 5: empate de prioridade usa createdAt mais recente", () => { /* duas regras priority 5 cobrindo a data, createdAt 2026-01 e 2026-06 → vale a de 2026-06 */ });
it("período CANCELLED não dá crédito", () => { /* → SINGLE, NO_PLAN */ });
// plan.test.ts — creditsUsable: PAID em qualquer dia → true; AWAITING no dia 10 → true; AWAITING no dia 11 → false; CANCELLED → false; null → false
```
- [ ] **Step 2:** FAIL. **Step 3:** Implementar conforme o pseudocódigo de 1.2 (`resolvePriceRule`: filtra ativas que cobrem a data, ordena por `priority` desc e depois `createdAt` desc). **Step 4:** PASS com 100%.
- [ ] **Step 5:** Commit `feat: cálculo de preço com regras e plano` e push.

### Task 8: Plano mensalista (créditos e conversões)

**Files:**
- Create: `src/modules/subscriptions/domain/types.ts`, `credits.ts` (`canActivatePeriod`), `conversions.ts`, `src/modules/subscriptions/index.ts`, `tests/unit/subscriptions/credits.test.ts`, `tests/unit/subscriptions/conversions.test.ts`

**Interfaces:**
- Produces:
  - `type SubscriptionPeriod = PlanPeriod` e reexportação de `creditsUsable` (ambos de `pricing`);
  - `canActivatePeriod(month: string, rules: PriceRule[]): { ok: true } | { ok: false; code: "PLAN_NOT_ALLOWED_IN_PERIOD" }` (decisão D4);
  - `type ApptForConversion = { id: string; startsAt: Date; status: AppointmentStatus; paymentKind: PaymentKind; subscriptionPeriodId: string | null }`;
  - `selectForCreditConversion(input: { appointments: ApptForConversion[]; period: SubscriptionPeriod; rules: PriceRule[]; now: Date; dueDay: number }): string[]` (ids em ordem de data, até os créditos restantes; só futuros, `CONFIRMED`, `SINGLE`, do mês do período, em dias com `planAllowed` e `creditsUsable`);
  - `selectForOverdueConversion(input: { appointments: ApptForConversion[]; period: SubscriptionPeriod; now: Date; dueDay: number }): string[]` (se `AWAITING_PAYMENT` e a data local de `now` já passou do `dueDay` do mês do período: os futuros `CONFIRMED` + `PLAN_CREDIT` deste período).
- Consumes: `PriceRule`, `resolvePriceRule`, `PlanPeriod`, `creditsUsable` (Task 7); `AppointmentStatus`, `PaymentKind` de `scheduling/domain/types.ts` (criar aqui: `"CONFIRMED" | "CANCELLED" | "COMPLETED" | "NO_SHOW"` e `"SINGLE" | "PLAN_CREDIT"`).

- [ ] **Step 1: Testes que falham** (casos 11–15):
  - caso 15: `canActivatePeriod("2026-12-01", DEFAULT_RULES)` → `{ ok: false, code: "PLAN_NOT_ALLOWED_IN_PERIOD" }`; janeiro → `{ ok: true }`; mês com uma regra de 3 dias `planAllowed: false` → `{ ok: true }` (D4);
  - caso 11: período AWAITING de jan/2027, `now` = `2027-01-11T03:05:00Z` (00:05 local), atendimentos PLAN_CREDIT em 15/01 e 20/01 e um em 05/01 já passado → `["a15", "a20"]`;
  - caso 12: o mesmo período agora PAID em 15/01, com `creditsUsed: 1`, e atendimentos SINGLE futuros em 18/01, 22/01, 25/01 e 29/01 → os 3 primeiros (`creditsTotal 4 − 1`);
  - casos 13–14: período de fev/2027 recém-ativado (AWAITING, `creditsUsed: 0`), `now` 25/01, atendimento SINGLE em 03/02 → `["a0203"]`; atendimento em 12/02 **não** entra (dia 12 > 10 com AWAITING);
  - atendimento CANCELLED, passado ou de outro mês nunca entra.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS com 100%.
- [ ] **Step 5:** Commit `feat: regras de crédito, ativação e conversões do plano` e push.

### Task 9: Disponibilidade

**Files:**
- Create: `src/modules/scheduling/domain/availability.ts`, `tests/unit/scheduling/availability.test.ts`
- Modify: `src/modules/scheduling/domain/types.ts`, `src/modules/scheduling/index.ts`

**Interfaces:**
- Produces:
  - `type ScheduleBlock = { startTime: string; endTime: string }` (HH:mm locais);
  - `type BusyInterval = { startsAt: Date; endsAt: Date }`;
  - `type Slot = { startsAt: Date; endsAt: Date; label: string; barberId: string }`;
  - `type AvailabilitySettings = { serviceDurationMinutes: number; slotStepMinutes: number; minLeadMinutes: number; maxAdvanceDays: number }`;
  - `availableSlots(input: { date: string; barberId: string; blocks: ScheduleBlock[]; busy: BusyInterval[]; dayClosed: boolean; now: Date; settings: AvailabilitySettings }): Slot[]`.

- [ ] **Step 1: Testes que falham** (casos 30–34 e Review Focus 3). `now` padrão: `2027-01-18T12:00:00Z` (segunda, 09:00 local); data alvo `2027-01-19`:
  - caso 32: blocos `[{ "09:00", "12:00" }]` → labels `["09:00", "09:50", "10:40"]`;
  - almoço: `[{ "09:00", "12:00" }, { "14:00", "16:00" }]` → `["09:00", "09:50", "10:40", "14:00", "14:50"]`;
  - Review Focus 3: busy 10:00–10:30 local → remove só o `"09:50"`;
  - atendimento existente 10:40–11:30 → remove `"10:40"`;
  - caso 33: `blocks: []` → `[]`;
  - caso 34: `dayClosed: true` → `[]`;
  - caso 30 (antecedência de 120 min, `now` às 09:00 locais do dia alvo `2027-01-18`): bloco 09:00–13:00 gera 09:00, 09:50, 10:40 e 11:30 (12:20 não cabe). Ficam só `["11:30"]`, porque 10:40 está a 100 min. Bloco 11:00–12:00 → `["11:00"]` (exatamente 120 min entra);
  - caso 31: data `now` + 31 dias → `[]`; + 30 dias → horários normais;
  - data no passado → `[]`;
  - `startsAt` em UTC: o `"09:00"` de 19/01 é `2027-01-19T12:00:00.000Z`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar o algoritmo de 01 (1.5). **Step 4:** PASS com 100%.
- [ ] **Step 5:** Commit `feat: cálculo de horários disponíveis` e push.

### Task 10: Limites por cliente e prazo de cancelamento

**Files:**
- Create: `src/modules/scheduling/domain/limits.ts`, `src/modules/scheduling/domain/cancellation.ts`, `tests/unit/scheduling/limits.test.ts`, `tests/unit/scheduling/cancellation.test.ts`

**Interfaces:**
- Produces:
  - `weekRange(date: string): { start: string; end: string }` (segunda a domingo);
  - `checkClientLimits(input: { target: Date; existing: { startsAt: Date; status: AppointmentStatus }[]; maxPerWeek: number; maxPerDay: number }): { ok: true } | { ok: false; code: "MAX_BOOKINGS_PER_WEEK" | "MAX_BOOKINGS_PER_DAY" }` (contam `CONFIRMED`, `COMPLETED` e `NO_SHOW`; verifica o dia antes da semana);
  - `type CancelSettings = { cancelHoursBefore: number; cancelEarliestTime: string; cancelPreviousDayTime: string }`;
  - `cancelDeadline(startsAt: Date, s: CancelSettings): Date`;
  - `canClientCancel(input: { startsAt: Date; status: AppointmentStatus; now: Date; settings: CancelSettings }): { ok: true } | { ok: false; code: "CANCEL_DEADLINE_PASSED"; deadline: Date } | { ok: false; code: "INVALID_TRANSITION" }`.

- [ ] **Step 1: Testes que falham:**
  - `weekRange("2027-01-20")` → `{ start: "2027-01-18", end: "2027-01-24" }`; `weekRange("2027-01-24")` (domingo) → mesma semana;
  - caso 16: 2 existentes na semana, alvo na quarta → `MAX_BOOKINGS_PER_WEEK`;
  - caso 17 (semana de 29/03 a 04/04/2027, que cruza março e abril): existentes em 2027-03-29 (seg) e 2027-04-01 (qui), alvo em 2027-04-03 (sáb) → `MAX_BOOKINGS_PER_WEEK`;
  - caso 18: 2 existentes, um deles `CANCELLED` → ok;
  - caso 19: 1 existente no mesmo dia → `MAX_BOOKINGS_PER_DAY`;
  - Review Focus 1 e 2 (fronteira da semana em UTC): existentes em 2027-01-20 10:00 local e em **`2027-01-25T02:30:00Z`** (domingo 24/01, 23:30 local, ainda na semana 18–24). Alvo `2027-01-25T12:00:00Z` (segunda 25/01, 09:00 local) → ok (semana nova); alvo `2027-01-23T12:00:00Z` (sábado) → `MAX_BOOKINGS_PER_WEEK`;
  - `cancelDeadline`, tabela de 1.7 (atendimentos na terça 2027-01-19): 09:00 → `2027-01-19T01:00:00Z` (seg 22:00 local); 12:00 → seg 22:00; 12:50 → seg 22:00; 13:00 → `2027-01-19T11:00:00Z` (ter 08:00); 16:20 → ter 11:20;
  - virada de mês: atendimento em `2027-02-01` 09:00 → prazo `2027-01-31` 22:00 local;
  - casos 20–22 com `canClientCancel`; status `CANCELLED` → `INVALID_TRANSITION`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS com 100%.
- [ ] **Step 5:** Commit `feat: limites por cliente e prazo de cancelamento` e push.

### Task 11: Ciclo de vida e pagamento do atendimento

**Files:**
- Create: `src/modules/scheduling/domain/lifecycle.ts`, `tests/unit/scheduling/lifecycle.test.ts`

**Interfaces:**
- Produces:
  - `type PaymentStatus = "NOT_APPLICABLE" | "PENDING" | "PAID"`;
  - `type ApptState = { status: AppointmentStatus; paymentKind: PaymentKind; paymentStatus: PaymentStatus; startsAt: Date; endsAt: Date; statusChangedAt: Date | null }`;
  - `complete(a: ApptState, paid: boolean): { status: "COMPLETED"; paymentStatus: PaymentStatus }`;
  - `markNoShow(a: ApptState): { status: "NO_SHOW"; paymentStatus: "NOT_APPLICABLE" }`;
  - `closeDay(a: ApptState, now: Date): { status: "COMPLETED"; paymentStatus: PaymentStatus } | null` (só `CONFIRMED` já terminado);
  - `correct(a: ApptState, target: { status: "COMPLETED" | "NO_SHOW"; paid?: boolean }, now: Date, correctionDays: number): { status; paymentStatus }`;
  - `markPaid(a: ApptState): { paymentStatus: "PAID" }`;
  - `creditDelta(from: AppointmentStatus, to: AppointmentStatus, paymentKind: PaymentKind): -1 | 0 | 1` (devolução e consumo de crédito numa mudança de status).
  - Transição inválida lança `DomainError("INVALID_TRANSITION")`.

- [ ] **Step 1: Testes que falham** (casos 23–26 e regras de 1.8):
  - caso 25: avulso `complete(paid=true)` → COMPLETED + PAID; `complete(paid=false)` → PENDING; plano → NOT_APPLICABLE;
  - caso 23: `creditDelta("CONFIRMED", "NO_SHOW", "PLAN_CREDIT")` → 0 (continua consumido); `("CONFIRMED", "CANCELLED", "PLAN_CREDIT")` → −1; avulso sempre 0;
  - caso 24: `markNoShow(avulso)` → NO_SHOW + NOT_APPLICABLE;
  - caso 26: `closeDay` de CONFIRMED com `endsAt` < `now` → COMPLETED + PAID (avulso); `endsAt` > `now` → null;
  - `correct` dentro de 7 dias: COMPLETED → NO_SHOW ok; 8 dias depois → `INVALID_TRANSITION`;
  - `markPaid` de PENDING → PAID; de plano → `INVALID_TRANSITION`;
  - CANCELLED → qualquer transição → `INVALID_TRANSITION`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementar. **Step 4:** PASS com 100%.
- [ ] **Step 5:** Commit `feat: ciclo de vida e pagamento do atendimento` e push.

---

## FASE 1: Banco

### Task 12: Postgres de teste, schema Drizzle e constraints

**Files:**
- Create: `docker-compose.yml` (postgres:16, porta 54329), `scripts/test-db.sh`, `drizzle.config.ts`, `src/shared/db/client.ts`, `src/shared/db/schema/{auth,scheduling,pricing,subscriptions,support,index}.ts`, `db/migrations/*` (gerado), `db/migrations/*_constraints.sql` (manual), `tests/integration/setup.ts`, `tests/integration/db/constraints.test.ts`, `vitest.integration.config.ts`
- Modify: `package.json` (`test:int`, `db:generate`, `db:migrate`)

**Interfaces:**
- Produces:
  - `db` (Drizzle + `pg` Pool, `import "server-only"`);
  - `withTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T>`;
  - tabelas de 03 (3.3 e 3.5): `user` (Better Auth + campos extras), `session`, `account`, `verification`, `two_factor`, `passkey`, `barbers`, `services`, `schedule_blocks`, `time_off`, `calendar_overrides`, `price_rules`, `settings`, `subscription_periods`, `appointments`, `idempotency_keys`, `email_outbox`, `audit_log`, com os enums de 3.2;
  - no setup de integração: `resetDb(): Promise<void>` (TRUNCATE em todas as tabelas de domínio) e `testDb` (conexão como `app_runtime`).

- [ ] **Step 1:** `scripts/test-db.sh`: se `.pgdata/` não existe, roda `initdb` (binários de `/usr/lib/postgresql/*/bin`, com o primeiro encontrado), sobe com `pg_ctl` na porta 54329, cria o banco `barbearia_test` e aplica `db/roles.sql` (Task 13; por ora, só o banco). Idempotente; `scripts/test-db.sh stop` para parar.
- [ ] **Step 2:** Schema Better Auth: instalar `better-auth`, criar `src/modules/auth/infra/auth.ts` mínimo (adaptador Drizzle; plugins `emailOTP`, `twoFactor`, `passkey`, `admin`; `user.additionalFields` com `role`, `status`, `phoneE164`, `profileCompletedAt`, `termsAcceptedAt`, `termsVersion`, `marketingOptIn`, `lastActivityAt`; geração de UUID conforme D2) e gerar `schema/auth.ts` com a CLI do Better Auth na versão instalada. Conferir a opção de UUID e registrar no ADR-008.
- [ ] **Step 3:** Demais tabelas em Drizzle, exatamente com as colunas, tipos, defaults e `CHECK`s de 03 (3.3, 3.5), índices de 3.6. `pnpm db:generate`.
- [ ] **Step 4:** Migration SQL manual `*_constraints.sql`:
  - `CREATE EXTENSION IF NOT EXISTS btree_gist`;
  - `appointments_no_overlap` (SQL de 3.4);
  - `schedule_blocks_no_overlap`: `EXCLUDE USING gist (barber_id WITH =, tsrange(date + start_time, date + end_time, '[)') WITH &&)`;
  - os `CHECK`s de coerência de `appointments` (3.3) que o Drizzle não gerou;
  - índice único parcial de regra padrão ativa por serviço.
- [ ] **Step 5: Testes de integração que falham** (`tests/integration/db/constraints.test.ts`, com `resetDb()` antes de cada teste):
  - caso 28: inserir dois atendimentos sobrepostos no mesmo barbeiro (10:00–10:50 e 10:40–11:30) → o segundo falha com SQLSTATE `23P01`; colados (10:00–10:50 e 10:50–11:40) → ok; sobreposto, mas com o primeiro `CANCELLED` → ok;
  - **10 inserções concorrentes** no mesmo horário (conexões separadas, `Promise.allSettled`) → exatamente 1 sucesso;
  - caso 27: período com `credits_total 4`, `credits_used 3`; 2 `UPDATE ... WHERE credits_used < credits_total RETURNING id` concorrentes (SQL de 3.4) → exatamente 1 linha retornada no total e `credits_used = 4`;
  - `CHECK`: `PLAN_CREDIT` sem `subscription_period_id` → falha; `PLAN_CREDIT` com `price_cents 2500` → falha; `payment_status PAID` em `PLAN_CREDIT` → falha;
  - `schedule_blocks` sobrepostos no mesmo dia → falha; mesmo horário em dias diferentes → ok;
  - segunda regra padrão ativa para o mesmo serviço → falha.
- [ ] **Step 6:** `scripts/test-db.sh && pnpm db:migrate && pnpm test:int` → FAIL antes da migration de constraints e PASS depois (rodar pelo `test-runner`).
- [ ] **Step 7:** Commit `feat: schema do banco com constraints de concorrência` e push. Atualizar o job `integration` do CI para rodar as migrations antes.

### Task 13: Permissões do banco e seeds

**Files:**
- Create: `db/roles.sql`, `db/migrations/*_grants.sql`, `db/seed/base.ts`, `db/seed/dev.ts`, `tests/integration/db/grants.test.ts`, `tests/integration/db/seed.test.ts`
- Modify: `package.json` (`db:seed:base`, `db:seed:dev`)

**Interfaces:**
- Produces: `seedBase(db): Promise<void>` (idempotente, com upsert) e `seedDev(db, opts: { now: Date }): Promise<void>` (**recusa rodar** se `DATABASE_URL` não for localhost nem o branch de preview: checagem de host em lista permitida).

- [ ] **Step 1:** `db/roles.sql`: cria `app_migrator`, `app_runtime` e `app_readonly` **sem senha** (comentário: definir a senha no console do provedor). Migration `*_grants.sql` com os GRANTs de 3.7 (`audit_log`: só `SELECT, INSERT` para `app_runtime`; `REVOKE` de `UPDATE, DELETE, TRUNCATE`).
- [ ] **Step 2: Testes que falham:**
  - como `app_runtime`: `INSERT` em `audit_log` ok; `UPDATE`, `DELETE` e `TRUNCATE` em `audit_log` → erro de permissão (`42501`); `CREATE TABLE x()` → `42501`;
  - como `app_readonly`: `INSERT` em qualquer tabela → `42501`;
  - `seedBase` rodado 2 vezes → 1 linha em `settings` (id 1, com os padrões de Global Constraints), 2 regras de preço (2500 padrão e 3500 dezembro), 1 serviço de 50 min, 1 barbeiro "André Rocha", **nenhum** `schedule_blocks`;
  - `seedDev` com `DATABASE_URL` apontando para `db.example.com` → lança erro; com localhost → ~30 clientes `@example.com`, blocos nas 2 próximas semanas (sem domingos nem feriados, usando `dayStatus`), períodos PAID, AWAITING e em atraso, atendimentos pagos e pendentes.
- [ ] **Step 3:** FAIL. **Step 4:** Implementar. **Step 5:** PASS.
- [ ] **Step 6:** Commit `feat: permissões mínimas do banco e seeds` e push.

**Fim da fase 1:**
- [ ] `test-runner`: `pnpm lint && pnpm typecheck && pnpm test --coverage && pnpm test:int && pnpm test:e2e`. Esperado: tudo verde e 100% em `domain/`.
- [ ] Opus: `superpowers:requesting-code-review` nas Tasks 6–13; conferir que os casos 1–37 e 39 da tabela 1.10 têm teste com o número no nome (`grep -c "caso " tests/unit`).
- [ ] `superpowers:verification-before-completion` e resumo para o dono, com o link do último commit.
- [ ] Opus escreve o plano detalhado da fase 2.
