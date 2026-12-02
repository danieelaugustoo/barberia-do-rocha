# Fase 2: Autenticação. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Login do cliente por código no e-mail, contas de admin/barbeiro com passkey + senha + TOTP, sessões com as regras da especificação, limite de tentativas no Upstash, CAPTCHA e o pipeline padrão de rotas (`withRoute`), tudo coberto pelos testes de segurança de 05 (5.13).

**Architecture:** O Better Auth faz a criptografia, o código, a sessão, o TOTP e a passkey; nós só configuramos e cercamos: um **limitador de tentativas próprio** (porta `RedisLike`, algoritmo puro, adaptador Upstash e em memória) aplicado por um **wrapper da rota `/api/auth/*`** e pelo `withRoute`; uma **camada de sessão** (`requireSession`) que aplica papel, bloqueio, perfil completo, inscrição do funcionário e "step-up"; e uma política de sessão própria (cliente 30 dias; admin 8h com 30 min de inatividade). O envio de e-mail entra por uma porta (`EmailSender`); a implementação real (Resend) é da fase 4.

**Tech Stack:** Better Auth 1.7.29 (+ `@better-auth/passkey`), `@upstash/redis`, `pino`, Zod 4, Drizzle, Vitest, Playwright (com autenticador virtual WebAuthn).

**Spec:** `docs/especificacao/05-autenticacao-e-seguranca.md` (principal), `04-backend-api.md` (4.1 pipeline, 4.3 erros), `08-notificacoes.md` (8.1 e-mails de login e de segurança, 8.4 cota), `06-frontend.md` (6.4 formulários), `09-qualidade-e-testes.md`, `02-arquitetura.md`. Pendências da revisão da fase 1: seção "Pendências herdadas" de `2026-12-01-roteiro.md`.

## Global Constraints

- **Segurança é o requisito número 1.** Em conflito entre simples e seguro, o seguro (05, 5.1). Sem criptografia caseira: hash, código, sessão, TOTP e passkey são do Better Auth. Confira nomes de opções nos tipos instalados (`node_modules/better-auth`), nunca de memória.
- Código de login: 6 dígitos, validade **10 min**, uso único, guardado em hash, **5 tentativas** erradas invalidam (05, 5.2).
- Cliente: sessão de **30 dias**, renovada com o uso. Admin/barbeiro: **8h no máximo** e **30 min de inatividade** (05, 5.3 e 5.4).
- Cookie: `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, **prefixo `__Host-` em produção** (05, 5.4).
- Rate limit no **Upstash Redis**, nunca em memória em produção; janela deslizante; **espera progressiva, nunca bloqueio permanente**; `429` com `Retry-After`; políticas de **login falham fechadas** (503), as demais abertas com alerta (05, 5.5).
- Tabela de limites (05, 5.5): `otp-request` 3/15 min por e-mail e 10/h por IP; `otp-verify` 10/h por e-mail e 30/h por IP (5 erros por código vêm do Better Auth); `admin-login` 5/15 min por conta e por IP, progressivo; `booking` 10/h por usuário; `profile` 10/h por usuário; `sensitive` 3/dia por usuário; `read` 120/min por usuário; `global` 100/min por IP.
- Teto diário de códigos de login: `settings.otp_daily_cap` (padrão **40**) por dia local de `America/Sao_Paulo`; alerta em 80% da cota diária do Resend (08, 8.4).
- IP do cliente **só** pelo header `x-nf-client-connection-ip` (Netlify); **nunca** `X-Forwarded-For`. Sem IP válido, todos caem num balde compartilhado (mais restrito).
- Nada de dado pessoal em chave do Redis, em log, em URL ou em fixture: e-mail e IP viram HMAC (`IP_HASH_SECRET`) antes de virar chave ou registro de auditoria.
- Papel e status do usuário **nunca** vêm do navegador. Zod `.strict()` com limite de tamanho em toda entrada (`z.strictObject`).
- Testes nunca tocam a rede externa nem o banco de produção; Turnstile e e-mail são simulados (`siteVerifyURLOverride`, `EmailSender` fake).
- Domínio puro: `src/modules/*/domain` não lê relógio, env, banco, `next` nem `better-auth` (lint já impede; cobertura de 100% do domínio continua exigida).
- Commits de uma linha `tipo: descrição`, na conta do dono (config local já feita), **sem** `Co-Authored-By`; push direto na `main` com lint, typecheck, unitários e integração verdes. `/security-review` antes do push final da fase.

## Review Focus

1. **Variações do mesmo e-mail furam o limite por e-mail** (`Vitima@Example.com`, espaços, `ｖitima@…` em largura total): o balde tem de ser o mesmo depois de normalizar. Teste na Task 3.
2. **Redis fora do ar nos caminhos de login**: o login deve **recusar (503)**, não liberar tentativas ilimitadas; nos demais, liberar e alertar. Teste na Task 3 e na Task 7.
3. **Sessão do admin no limite**: exatamente 30 min parado expira, 29 min não; 8h de uso contínuo derrubam a sessão mesmo ativa; cliente perto dos 30 dias. Teste na Task 2 (domínio) e na Task 8.
4. **Cliente bloqueado depois de logar**: a sessão que já existia precisa ser recusada na **próxima requisição** (o status é checado a cada requisição, não só na criação da sessão). Teste na Task 8.
5. **Cabeçalho de IP forjado**: `X-Forwarded-For` enviado pelo atacante é ignorado e um valor inválido em `x-nf-client-connection-ip` cai no balde compartilhado, nunca vira "IP livre". Teste na Task 2.
6. **Pedir código é indistinguível** entre e-mail conhecido e desconhecido (mesma resposta, mesmo status), e o cadastro por senha segue fechado. Teste na Task 7.

## Decisões técnicas deste plano (aprovar antes de executar)

| # | Decisão | Alternativa descartada |
|---|---|---|
| D1 | **Limitador próprio**, aplicado num wrapper da rota `/api/auth/*` e no `withRoute`. O algoritmo (janela deslizante + trava progressiva) é puro e roda sobre uma interface mínima `RedisLike`: o Upstash em produção, um Redis em memória nos testes. O limitador interno do Better Auth fica desligado | `@upstash/ratelimit` (sem trava progressiva nem chave por e-mail, difícil de testar sem Redis real) e o limitador do Better Auth (chave só por IP e caminho). Custo: ~150 linhas nossas, todas testadas. Não instalamos `@upstash/ratelimit`, só `@upstash/redis` |
| D2 | **Política de sessão própria**: `disableSessionRefresh: true`; a expiração deslizante e o teto absoluto (`maxExpiresAt`, campo extra da sessão) são aplicados por `requireSession`, com a regra pura em `domain/session-policy.ts` | Deixar o Better Auth renovar: ele usaria um único `expiresIn` para todos e o admin ganharia 30 dias |
| D3 | **Step-up = sessão "fresca"** do Better Auth (`freshAge: 600` s, 10 min). Reautenticar cria uma sessão nova, que satisfaz a checagem. É o mesmo mecanismo que o registro de passkey já exige | Marcador `stepUpAt` próprio: mais código e mais uma superfície a proteger |
| D4 | **Conta de funcionário nasce só pela linha de comando** (`pnpm admin:create`): o script cria o usuário com papel e uma **senha provisória aleatória impressa uma vez**; no primeiro login, `requireSession` só libera as rotas de inscrição até a pessoa **trocar a senha, ativar o TOTP e cadastrar uma passkey** ("funcionário não inscrito" → erro `ENROLLMENT_REQUIRED`). Na fase 4 o script passa a mandar um convite por e-mail em vez de imprimir | Login do primeiro acesso por código de e-mail: o TOTP exigiria senha de qualquer forma |
| D5 | **Resend só na fase 4.** Aqui, a porta `EmailSender` com `FakeEmailSender` (memória, testes) e `FileEmailSender` (JSONL em arquivo, só fora de produção, para o Playwright ler o código). Em produção o app recusa subir com driver fake (as variáveis de ambiente validam) | Implementar o Resend agora: depende do domínio, que ainda não existe |
| D6 | **Turnstile pelo plugin `captcha` do Better Auth** nos caminhos `/email-otp/send-verification-otp` e `/sign-in/email`. A passkey não usa CAPTCHA (WebAuthn já resiste a phishing). Nos testes, `siteVerifyURLOverride` aponta para uma rota local de teste; o CSP ganha os domínios do Turnstile | Verificar o token à mão: reimplementar o que o plugin já faz |
| D7 | `ErrorCode` ganha `ENROLLMENT_REQUIRED` (403); a tabela 4.3 da especificação é atualizada | Reaproveitar `FORBIDDEN`: o front não saberia mandar para a tela de inscrição |
| D8 | Telas desta fase são **funcionais e sem identidade visual** (a logo e a paleta chegam depois): `/entrar`, `/cadastro`, `/admin/entrar`, `/admin/seguranca`. Login com Google fica fora do MVP | Esperar a identidade para fazer telas: o fluxo precisa de E2E agora |

## Quem faz o quê

| Etapa | Quem | Observação |
|---|---|---|
| Plano | Opus (modo plano) | Este documento |
| Implementação das Tasks 1–16 | Sonnet, TDD estrito | Uma task, um commit; push depois de lint + typecheck + unitários + integração |
| Rodar suítes pesadas (integração, E2E, completa) | `test-runner` (Haiku) | Unitárias rápidas pelo `task-done` |
| Busca no código | `Explore` | Sob demanda |
| **Revisão de checkpoint** | Opus (subagente revisor), `/security-review` | **Duas**: depois da Task 8 (infra + servidor de autenticação) e depois da Task 14 (funcionários). Mais a revisão final da fase |
| Aprovação, contas Upstash e Turnstile | Você | Só para o deploy; nos testes não precisa de conta |

## Estrutura de arquivos

```
src/shared/http/{client-ip.ts, hmac.ts, problem.ts, problem-catalog.ts, route-core.ts, request-body.ts}
src/shared/logger/index.ts                       (pino com redaction)
src/shared/ratelimit/{algorithm.ts, policies.ts, limiter.ts, redis-like.ts, memory-redis.ts, upstash-redis.ts, index.ts}
src/shared/email/{email-sender.ts, fake-email-sender.ts, file-email-sender.ts, index.ts}
src/server/route.ts                              (withRoute ligado às dependências reais)
src/modules/auth/domain/{session-policy.ts, auth-policies.ts, enrollment.ts, device.ts, email.ts}
src/modules/auth/application/{require-session.ts, auth-route.ts, login-code.ts, staff-bootstrap.ts, staff-notifier.ts}
src/modules/auth/infra/{auth.ts, auth-options.ts, session-repo.ts, device-repo.ts}
src/modules/clients/domain/{phone.ts, profile.ts}  src/modules/clients/application/complete-profile.ts  src/modules/clients/infra/client-repo.ts
src/modules/audit/domain/sanitize.ts  src/modules/audit/application/record-audit.ts
src/app/api/auth/[...all]/route.ts  src/app/api/v1/me/route.ts  src/app/api/v1/me/profile/route.ts  src/app/api/dev/turnstile-verify/route.ts
src/app/(public)/entrar/*  src/app/(cliente)/cadastro/*  src/app/(cliente)/layout.tsx  src/app/admin/entrar/*  src/app/admin/seguranca/*  src/app/admin/layout.tsx
src/components/{TurnstileWidget.tsx, OtpInput.tsx}
scripts/admin-create.ts                          db/migrations/0005_auth_fase2.sql (gerada) + schema
tests/unit/**  tests/integration/auth/**  tests/e2e/auth.spec.ts  tests/helpers/{totp.ts, fake-redis.ts}
```

---

## PARTE A: Infraestrutura

### Task 1: Variáveis de ambiente e dependências

**Files:**
- Modify: `src/shared/env-schema.ts`, `.env.example`, `package.json`
- Test: `tests/unit/shared/env.test.ts`

**Interfaces:**
- Produces: `Env` ganha `EMAIL_DRIVER: "fake" | "file" | "resend"` (padrão `"fake"`), `EMAIL_OUTBOX_FILE?`, `TURNSTILE_VERIFY_URL?`; em `NODE_ENV=production` são **obrigatórias**: `BETTER_AUTH_SECRET` (≥ 32), `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `IP_HASH_SECRET` (≥ 32), `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `EMAIL_DRIVER="resend"`. Fora de produção continuam opcionais.

- [ ] **Step 1: Testes que falham** (`parseEnv`): produção sem `IP_HASH_SECRET` → lança e a mensagem cita só o **nome**; produção com `EMAIL_DRIVER: "fake"` ou `"file"` → lança; produção com `TURNSTILE_VERIFY_URL` definido → lança; desenvolvimento sem nada disso → ok; `BETTER_AUTH_SECRET` com 31 caracteres em produção → lança; nenhum valor aparece na mensagem de erro.
- [ ] **Step 2:** `pnpm test` → FAIL. **Step 3:** estender o schema com `superRefine` condicionado a `NODE_ENV === "production"`. Instalar `@upstash/redis` e `pino` (ambos já na tabela 2.1). Atualizar `.env.example` (só nomes).
- [ ] **Step 4:** PASS. **Step 5:** commit `feat: variáveis de ambiente de autenticação`.

### Task 2: IP do cliente, HMAC, e-mail normalizado e política de sessão (domínio puro)

**Files:**
- Create: `src/shared/http/client-ip.ts`, `src/shared/http/hmac.ts`, `src/modules/auth/domain/email.ts`, `src/modules/auth/domain/session-types.ts`, `src/modules/auth/domain/session-policy.ts`, `src/modules/auth/index.ts`
- Test: `tests/unit/shared/client-ip.test.ts`, `tests/unit/shared/hmac.test.ts`, `tests/unit/auth/email.test.ts`, `tests/unit/auth/session-policy.test.ts`

**Interfaces:**
- Produces:
  - `clientIp(headers: Headers): string | null` (só `x-nf-client-connection-ip`, validado com `net.isIP`; ignora `x-forwarded-for`);
  - `hmacHex(secret: string, value: string): string` (SHA-256, hex);
  - `normalizeEmail(raw: string): string` (NFKC, minúsculas, trim);
  - em `session-types.ts`: `type StaffRole = "BARBER" | "ADMIN"`; `type Role = "CLIENT" | StaffRole`; `type AuthedSession = { sessionId: string; userId: string; email: string; name: string; role: Role; profileComplete: boolean; fresh: boolean; enrolled: boolean }`; `type SessionOpts = { roles?: Role[]; allowIncompleteProfile?: boolean; allowUnenrolledStaff?: boolean; fresh?: boolean }` (exportados por `src/modules/auth/index.ts`);
  - `sessionTimes(role: Role, now: Date): { expiresAt: Date; maxExpiresAt: Date | null }` (cliente: `expiresAt` +30 dias e **`maxExpiresAt` nulo**, sem teto absoluto, porque a sessão é renovada com o uso; staff: `expiresAt` +30 min, `maxExpiresAt` +8 h);
  - `slideSession(input: { role: Role; now: Date; expiresAt: Date; maxExpiresAt: Date | null }): { status: "EXPIRED" } | { status: "OK"; expiresAt: Date; changed: boolean }` (`changed` só quando o ganho é ≥ 1 min no staff e ≥ 1 dia no cliente, para não gravar a cada requisição; nunca passa de `maxExpiresAt`).

- [ ] **Step 1: Testes que falham.**
  - `clientIp`: header válido IPv4 e IPv6 → o valor; header ausente → `null`; `"1.2.3.4, 5.6.7.8"` → `null`; `"nao-e-ip"` → `null`; **Review Focus 5**: com `x-forwarded-for: 9.9.9.9` e sem o header da Netlify → `null`.
  - `hmacHex`: determinístico, 64 hex, segredos diferentes dão saídas diferentes, a saída não contém o valor.
  - `normalizeEmail`: `" Vitima@Example.COM "` e `"ｖitima@example.com"` (largura total) → `"vitima@example.com"` (**Review Focus 1**).
  - `sessionTimes`: cliente em `2027-01-15T12:00:00Z` → `2027-02-14T12:00:00Z`; admin → `expiresAt` 12:30, `maxExpiresAt` 20:00.
  - `slideSession` (**Review Focus 3**): admin criado 12:00, `now` 12:29:59 → OK e estende; `now` 12:30:00 → EXPIRED; ativo continuamente, `now` 20:00:00 → EXPIRED mesmo que `expiresAt` estivesse no futuro; `expiresAt` nunca excede `maxExpiresAt`; staff com ganho de 30 s → `changed: false`; cliente com 10 min de ganho → `changed: false`, com 1 dia → `true`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS com 100% de cobertura do domínio.
- [ ] **Step 5:** commit `feat: ip confiável, hmac e política de sessão`.

### Task 3: Limitador de tentativas

**Files:**
- Create: `src/shared/ratelimit/{algorithm.ts, policies.ts, limiter.ts, redis-like.ts, memory-redis.ts, upstash-redis.ts, index.ts}`, `tests/helpers/fake-redis.ts` (reexporta o `memory-redis` com relógio controlável)
- Test: `tests/unit/shared/ratelimit-algorithm.test.ts`, `tests/unit/shared/ratelimit.test.ts`

**Interfaces:**
- Produces:
  - `interface RedisLike { incr(key: string): Promise<number>; expire(key: string, seconds: number): Promise<void>; ttl(key: string): Promise<number>; get(key: string): Promise<number | null>; set(key: string, value: number, opts: { ex: number }): Promise<void> }` (a implementação do Upstash é um adaptador fino sobre `@upstash/redis`; a em memória aceita um `Clock`);
  - `slidingCount(input: { current: number; previous: number; elapsedSeconds: number; windowSeconds: number }): number` = `current + previous * (1 - elapsed/window)`;
  - `lockSeconds(strikes: number): number` = `min(60 * 2^(strikes-1), 3600)`;
  - `type PolicyName = "otp-request" | "otp-verify" | "admin-login" | "booking" | "profile" | "sensitive" | "read" | "global"`; `POLICIES: Record<PolicyName, { failClosed: boolean; rules: { by: "email" | "ip" | "user" | "account"; limit: number; windowSeconds: number; progressive: boolean }[] }>` com os valores de Global Constraints (`failClosed: true` em `otp-request`, `otp-verify`, `admin-login`);
  - `type Decision = { allowed: true } | { allowed: false; reason: "LIMITED"; retryAfterSeconds: number } | { allowed: false; reason: "UNAVAILABLE" }`;
  - `class RateLimiter { constructor(deps: { redis: RedisLike; clock: Clock; hmacSecret: string; onError?: (e: unknown, policy: PolicyName) => void }); check(policy: PolicyName, ids: Partial<Record<"email" | "ip" | "user" | "account", string | null>>): Promise<Decision>; consumeDaily(name: string, cap: number): Promise<{ allowed: boolean; used: number }> }`.
  - Chaves: `rl:<policy>:<by>:<hmac(id normalizado)>:<janela>`; `ip` nulo usa o id `"sem-ip"`; e-mail passa por `normalizeEmail` antes do HMAC.

- [ ] **Step 1: Testes que falham.**
  - `slidingCount`/`lockSeconds`: tabela de valores (strikes 1→60, 2→120, 6→1920, 7→3600, 20→3600).
  - `check` com relógio e Redis em memória: `otp-request` por e-mail, 3 chamadas passam e a 4ª → `LIMITED` com `retryAfterSeconds` > 0 e ≤ 900; **depois de 15 min** a janela libera; limite por IP independente do por e-mail.
  - **Review Focus 1**: `"Vitima@Example.com"`, `" vitima@example.com "` e `"ｖitima@example.com"` consomem o **mesmo** balde (a 4ª variação já cai em `LIMITED`).
  - Progressivo: 5 tentativas de `admin-login` passam, a 6ª nega e **trava**; durante a trava toda chamada nega com `retryAfterSeconds` decrescente; passada a trava (60 s) libera; segunda violação trava 120 s.
  - **Chaves sem dado pessoal**: depois de chamadas com `vitima@example.com` e `203.0.113.7`, nenhuma chave do Redis contém `vitima`, `example.com` nem `203.0.113`.
  - **Review Focus 2**: `redis` que lança erro → `otp-request` retorna `UNAVAILABLE`; `booking` retorna `allowed: true` e chama `onError`.
  - `consumeDaily("otp", 40)`: 40 passam, a 41ª nega; o contador reinicia no dia local seguinte (virada às 00:00 de `America/Sao_Paulo`, não às 00:00 UTC), com `now` = `2027-01-16T02:59:59Z` (ainda dia 15) e `2027-01-16T03:00:00Z` (dia 16).
- [ ] **Step 2:** FAIL. **Step 3:** implementar o algoritmo com "incrementa e compara": `n = incr(janelaAtual)`; na primeira vez `expire(2 * janela)`; `previous = get(janelaAnterior) ?? 0`; permitido se `slidingCount ≤ limit`. Ao negar numa regra `progressive`, incrementa `rl:strike:...` (TTL 24 h) e grava `rl:lock:...` com TTL `lockSeconds(strikes)`. Negar sem trava usa como `retryAfterSeconds` o que falta da janela (arredondado para cima).
- [ ] **Step 4:** PASS. **Step 5:** commit `feat: limitador de tentativas com trava progressiva`.

### Task 4: Erros em formato Problem Details e o pipeline `withRoute`

**Files:**
- Create: `src/shared/logger/index.ts`, `src/shared/http/{problem.ts, problem-catalog.ts, request-body.ts, route-core.ts}`, `src/server/route.ts`
- Modify: `src/shared/errors/index.ts` (novo código `ENROLLMENT_REQUIRED`), `docs/especificacao/04-backend-api.md` (tabela 4.3)
- Test: `tests/unit/shared/problem.test.ts`, `tests/unit/shared/route-core.test.ts`, `tests/unit/shared/logger.test.ts`

**Interfaces:**
- Produces:
  - `problemFor(code: ErrorCode, meta?: Record<string, unknown>, requestId?: string): { status: number; body: ProblemBody }` com o catálogo de 04 (4.3) em pt-BR, placeholders `{min}`, `{max}`, `{n}`, `{tempo}`, `{prazo}` preenchidos de `meta`;
  - `createRouteFactory(deps: RouteDeps): <B, Q>(config: RouteConfig<B, Q>, handler: Handler<B, Q>) => (req: Request) => Promise<Response>`, onde `RouteDeps = { session: (headers: Headers, opts: SessionOpts) => Promise<AuthedSession | null>; limiter: RateLimiter; clock: Clock; logger: Logger; appOrigin: string; newRequestId: () => string }`;
  - `RouteConfig<B, Q> = { auth: "public" | "client" | "barber" | "admin"; stepUp?: boolean; rateLimit?: PolicyName; allowIncompleteProfile?: boolean; allowUnenrolledStaff?: boolean; body?: ZodType<B>; query?: ZodType<Q> }` (`"barber"` aceita BARBER e ADMIN);
  - `Handler<B, Q> = (args: { session: AuthedSession | null; body: B; query: Q; ctx: { requestId: string; ip: string | null; clock: Clock; logger: Logger } }) => Promise<unknown | Response>` (objeto → 200 JSON; `Response` passa direto);
  - `AuthedSession` e `SessionOpts` vêm da Task 2 (`@/modules/auth`); `RouteDeps.session` é só o contrato (a implementação real é da Task 8).
  - `src/server/route.ts` exporta `withRoute` ligado ao Redis do Upstash, ao `requireSession` e ao `pino` reais.
- Ordem **fixa** dos passos (04, 4.1, sem idempotência, que é da fase 3): (1) `requestId` + header `X-Request-Id`; (2) em mutação, `Origin` igual ao `appOrigin` ou `Sec-Fetch-Site: same-origin`, senão 403 `CSRF_REJECTED`; (3) `Content-Type: application/json` e corpo ≤ 16 KB, senão 415/413; (4) sessão: 401 `UNAUTHENTICATED`, papel 403 `FORBIDDEN`, `ACCOUNT_BLOCKED`, `PROFILE_INCOMPLETE`, `ENROLLMENT_REQUIRED`; (5) step-up: 403 `STEP_UP_REQUIRED`; (6) rate limit da política + `global` por IP: 429 `RATE_LIMITED` com `Retry-After`, ou 503 se `UNAVAILABLE`; (7) Zod (query e body) com 400 `VALIDATION_FAILED` e erros por campo; (8) handler; (9) `DomainError` → problema; erro inesperado → 500 `INTERNAL` genérico com `requestId`; (10) log de acesso: método, **rota (template, sem ids)**, status, latência, `requestId`, `userId`; (11) `Cache-Control: no-store` em toda resposta autenticada.

- [ ] **Step 1: Testes que falham** (`route-core` com dependências falsas, sem banco):
  - um teste por passo, com a ordem provada: requisição sem `Origin` e sem sessão → 403 `CSRF_REJECTED` (a origem vem **antes** da sessão); corpo de 17 KB → 413; `text/plain` → 415; sem sessão em rota `client` → 401; sessão `CLIENT` em rota `admin` → 403; `BLOCKED` → 403 `ACCOUNT_BLOCKED`; perfil incompleto → 403 `PROFILE_INCOMPLETE`, e passa com `allowIncompleteProfile`; staff não inscrito → 403 `ENROLLMENT_REQUIRED`, e passa com `allowUnenrolledStaff`; `stepUp: true` com sessão não fresca → 403 `STEP_UP_REQUIRED`;
  - rate limit: 429 com `Retry-After: <n>`; limitador `UNAVAILABLE` → 503; a política `global` também é aplicada;
  - Zod: campo extra num `z.strictObject` → 400 com o nome do campo; mensagens em pt-BR; `query` inválida → 400;
  - `DomainError("SLOT_TAKEN")` → 409 com a mensagem do catálogo; `throw new Error("segredo")` → 500 `INTERNAL`, o corpo **não** contém `"segredo"` e traz o `requestId`;
  - log de acesso: tem `requestId`, rota como template (`/api/v1/appointments/:id`), **não** tem e-mail, telefone, cookie nem corpo; `logger.test`: um objeto com `email`, `phone`, `cookie`, `authorization`, `password` sai com `[Redacted]`;
  - `problemFor`: cada código do catálogo 4.3 devolve o status e o texto da especificação; `{n}` substituído.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. `pino` com `redact` para `*.email`, `*.phone`, `*.password`, `req.headers.cookie`, `req.headers.authorization`. **Step 4:** PASS.
- [ ] **Step 5:** commit `feat: withRoute, erros problem details e logger sem dados pessoais`.

### Task 5: Porta de e-mail

**Files:**
- Create: `src/shared/email/{email-sender.ts, fake-email-sender.ts, file-email-sender.ts, index.ts}`
- Test: `tests/unit/shared/email-sender.test.ts`

**Interfaces:**
- Produces: `type EmailMessage = { kind: "login_code" | "admin_new_device" | "admin_security_change"; to: string; subject: string; text: string }`; `interface EmailSender { send(message: EmailMessage): Promise<void> }`; `class FakeEmailSender implements EmailSender { sent: EmailMessage[]; last(to: string): EmailMessage | undefined; clear(): void }`; `class FileEmailSender implements EmailSender` (acrescenta uma linha JSON por e-mail em `EMAIL_OUTBOX_FILE`); `createEmailSender(env: Pick<Env, "EMAIL_DRIVER" | "EMAIL_OUTBOX_FILE" | "NODE_ENV">): EmailSender` (driver `resend` lança "não implementado até a fase 4"; `file` sem arquivo lança; `fake`/`file` em produção lançam).

- [ ] **Step 1: Testes que falham:** fake guarda e devolve o último por destinatário (comparação sem diferenciar maiúsculas); file grava JSONL e cada linha é um JSON válido; `createEmailSender` recusa `fake` e `file` em produção e `resend` ainda não implementado; **o código de login não aparece em nenhum log** (o sender nunca registra `text`).
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS. **Step 5:** commit `feat: porta de envio de e-mail com drivers de teste`.

---

## PARTE B: Servidor de autenticação

### Task 6: Esquema (campos novos) e política de rotas de autenticação

**Files:**
- Modify: `src/modules/auth/infra/auth-options.ts` (campos extras), `src/shared/db/schema/auth.ts`, `db/migrations/` (gerada: `0005_*`)
- Create: `src/modules/auth/domain/auth-policies.ts`, `src/shared/db/schema/staff.ts` (`known_devices`)
- Test: `tests/unit/auth/auth-policies.test.ts`, `tests/integration/db/auth-schema.test.ts`

**Interfaces:**
- Produces (banco): `user.must_change_password boolean NOT NULL DEFAULT false`; `session.max_expires_at timestamptz` (campo extra do Better Auth, `input: false`); tabela `known_devices(user_id uuid FK user, fingerprint char(64), label varchar(80) NOT NULL, first_seen_at timestamptz, last_seen_at timestamptz, PRIMARY KEY (user_id, fingerprint))`. Regerar o schema pela CLI e reaplicar os ajustes manuais do ADR-008.
- Produces (domínio): `authPolicyFor(method: string, path: string): { policy: PolicyName; ids: ("email" | "ip" | "account")[] }` — `/email-otp/send-verification-otp` → `otp-request` (e-mail + IP); `/sign-in/email-otp` → `otp-verify` (e-mail + IP); `/sign-in/email`, `/two-factor/verify-totp`, `/two-factor/verify-backup-code`, `/passkey/verify-authentication` → `admin-login` (conta quando houver e-mail no corpo, e IP); qualquer outro caminho → `global` (IP). **Todo caminho tem política**; o padrão é `global`.
- Migration nova gerada por `pnpm db:generate`; as concessões da 0002/0003 já cobrem a tabela nova (privilégios padrão do migrator). Conferir no teste.

- [ ] **Step 1: Testes que falham:** `authPolicyFor` para cada caminho da lista, para um caminho desconhecido (→ `global`) e para um caminho com barra final ou maiúsculas; integração: inserir `known_devices` duplicado (mesmo usuário e fingerprint) → `23505`; `label` com 81 caracteres → `22001`; `app_runtime` consegue inserir e `app_readonly` **não** lê `known_devices`.
- [ ] **Step 2:** FAIL. **Step 3:** adicionar os campos ao `authOptions` e à CLI de geração (`db/better-auth.config.ts`), gerar, ajustar, `pnpm db:generate`; revogar `SELECT` de `known_devices` para `app_readonly` numa migration manual `0006_*` (dado pessoal de dispositivo). **Step 4:** PASS (`pnpm test` e `pnpm test:int`).
- [ ] **Step 5:** commit `feat: campos de sessão, dispositivos conhecidos e política de rotas de autenticação`.

### Task 7: Servidor de autenticação (`createAuth`) e wrapper da rota

**Files:**
- Modify: `src/modules/auth/infra/auth-options.ts` (passa a receber dependências), `src/modules/auth/infra/auth.ts`
- Create: `src/modules/auth/application/{auth-route.ts, login-code.ts}`, `src/app/api/auth/[...all]/route.ts`, `src/app/api/dev/turnstile-verify/route.ts`
- Test: `tests/integration/auth/login.test.ts`, `tests/integration/auth/rate-limit.test.ts`, `tests/integration/auth/cookies.test.ts`, `tests/unit/auth/auth-options.test.ts`

**Interfaces:**
- Produces: `createAuth(db: AdapterDb, deps: { emailSender: EmailSender; env: AuthEnv; clock?: Clock; ttl?: Partial<{ otpExpiresIn: number }> }): Auth` (o parâmetro `ttl` existe **só** para testes encurtarem o prazo do código; nunca afrouxa limites).
  - Opções fixas: `advanced.cookiePrefix: "__Host-"` + `useSecureCookies: false` + `defaultCookieAttributes: { secure: true, httpOnly: true, sameSite: "lax", path: "/" }` **somente em produção** (fora dela, nomes e atributos padrão); `trustedOrigins: [env.NEXT_PUBLIC_APP_URL]`; `advanced.ipAddress.ipAddressHeaders: ["x-nf-client-connection-ip"]`; `rateLimit: { enabled: false }`; `session: { expiresIn: 2592000, disableSessionRefresh: true, freshAge: 600 }`.
  - `databaseHooks.user.create.before`: força `role: "CLIENT"`, `status: "ACTIVE"` e `email: normalizeEmail(email)`, ignorando qualquer valor recebido; `databaseHooks.session.create.before`: devolve `false` se o usuário não está `ACTIVE` (cobre `BLOCKED` e `ANONYMIZED`) e grava `expiresAt`/`maxExpiresAt` por `sessionTimes(role, now)`.
  - `emailOTP`: `otpLength 6`, `expiresIn 600`, `allowedAttempts 5`, `storeOTP "hashed"`, `disableSignUp false`; `sendVerificationOTP` só aceita `type === "sign-in"` e chama `sendLoginCode`.
  - `captcha({ provider: "cloudflare-turnstile", secretKey, endpoints: ["/email-otp/send-verification-otp", "/sign-in/email"], siteVerifyURLOverride: env.TURNSTILE_VERIFY_URL })`.
  - `disabledPaths` (acrescenta aos da fase 1): `/admin/update-user`, `/admin/ban-user`, `/admin/unban-user`, `/email-otp/verify-email`, `/email-otp/change-email`, `/email-otp/request-email-change`, `/email-otp/request-password-reset`, `/email-otp/reset-password`, `/email-otp/check-verification-otp`, `/forget-password/email-otp`.
  - `sendLoginCode(deps: { emailSender; limiter; settings: () => Promise<{ otpDailyCap: number }>; clock }): (email: string, otp: string) => Promise<void>`: consome o teto diário (`consumeDaily("otp", cap)`); acima do teto lança `DomainError("RATE_LIMITED", { tempo })`; envia `EmailMessage` `kind: "login_code"` com o assunto "Seu código de acesso"; alerta (log `warn`) ao passar de 80% do teto.
  - `handleAuthRequest(req: Request, deps: { auth: Auth; limiter: RateLimiter; logger: Logger }): Promise<Response>`: lê o corpo (só `application/json`, ≤ 16 KB) para achar o e-mail, aplica `authPolicyFor`, devolve 429/503 em Problem Details **antes** de chamar `auth.handler`; GET passa pela política `global`. `src/app/api/auth/[...all]/route.ts` exporta `GET` e `POST` chamando `handleAuthRequest` com as dependências reais.
  - `src/app/api/dev/turnstile-verify/route.ts`: responde `{ success: true }` para o token `"stub-token"` e `{ success: false }` para o resto; devolve **404 em produção**.

- [ ] **Step 1: Testes que falham** (integração, banco real, `FakeEmailSender`, `MemoryRedis`, `siteVerifyURLOverride` apontando para um servidor HTTP local de teste):
  - **Login**: pedir código para `novo@example.com` (com o header `x-captcha-response: stub-token`) → 200; o `FakeEmailSender` recebeu 1 e-mail com 6 dígitos; entrar com o código → 200 e `Set-Cookie`; o usuário criado tem `role CLIENT` e `status ACTIVE` (mesmo se o corpo mandar `role: "ADMIN"`); a sessão tem `maxExpiresAt` nulo (cliente não tem teto absoluto).
  - **Código** (05, 5.13): errado 5 vezes → o 6º, com o código **certo**, é recusado; reuso do mesmo código → recusado; código expirado (instância com `ttl.otpExpiresIn: 1` e espera de 1,1 s) → recusado; pedir um código novo invalida o anterior.
  - **Review Focus 6**: resposta de "pedir código" para e-mail já cadastrado e para e-mail novo têm **o mesmo status e o mesmo corpo**; `POST /sign-up/email` → 4xx e nenhum usuário criado.
  - **CAPTCHA**: sem o header → 4xx e **nenhum e-mail enviado**; token inválido → 4xx.
  - **Limites pelo wrapper**: 3 pedidos de código por e-mail passam e o 4º → 429 com `Retry-After`; o mesmo e-mail com variação de maiúsculas conta no mesmo balde; 11 pedidos do mesmo IP (e-mails diferentes) → o 11º 429; **Review Focus 2**: Redis lançando erro → pedir código dá 503 e nenhum e-mail sai; 41º código do dia → 429 e nenhum e-mail; um caminho qualquer sem política cai em `global`.
  - **Cookies** (instância criada em modo produção): o nome começa com `__Host-`; atributos `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, **sem** `Domain`; fora de produção, o nome é o padrão.
  - **Superfície**: cada caminho de `disabledPaths` responde 404; o login por e-mail e senha de usuário sem inscrição continua existindo (será protegido na Task 8).
  - `auth-options.test` (unitário): opções fixas conferidas (prefixo, `freshAge`, `disableSessionRefresh`, `rateLimit.enabled === false`, plugins incluindo `have-i-been-pwned`, `captcha`).
- [ ] **Step 2:** FAIL. **Step 3:** implementar. Os nomes exatos das opções (`captcha.endpoints`, `twoFactor.backupCodeOptions`, `passkey.rpID`/`origin`) vêm dos tipos instalados; se algum divergir do descrito aqui, registrar no ledger e seguir os tipos. **Step 4:** PASS (`pnpm test:int` pelo `test-runner`).
- [ ] **Step 5:** commit `feat: servidor de autenticação com código por e-mail, captcha e limites`.

### Task 8: Camada de sessão (`requireSession`)

**Files:**
- Create: `src/modules/auth/application/require-session.ts`, `src/modules/auth/infra/session-repo.ts`, `src/modules/auth/domain/enrollment.ts`
- Modify: `src/modules/auth/index.ts`, `src/server/route.ts`
- Test: `tests/unit/auth/enrollment.test.ts`, `tests/integration/auth/require-session.test.ts`

**Interfaces:**
- Produces:
  - `enrollmentStatus(i: { role: Role; twoFactorEnabled: boolean; passkeyCount: number; mustChangePassword: boolean }): { enrolled: boolean; missing: ("PASSWORD_CHANGE" | "TOTP" | "PASSKEY")[] }` (cliente: sempre `enrolled: true`);
  - consome `AuthedSession` e `SessionOpts` (Task 2);
  - `requireSession(headers: Headers, opts: SessionOpts, deps: { auth: Auth; repo: SessionRepo; clock: Clock }): Promise<AuthedSession>` — lança `DomainError`: `UNAUTHENTICATED`, `FORBIDDEN`, `ACCOUNT_BLOCKED`, `PROFILE_INCOMPLETE`, `ENROLLMENT_REQUIRED`, `STEP_UP_REQUIRED`. Cada chamada: lê a sessão pelo Better Auth, **relê `user.status` do banco**, aplica `slideSession` (grava `expiresAt` só quando `changed`; sessão `EXPIRED` é revogada e vira `UNAUTHENTICATED`), atualiza `user.last_activity_at` no máximo 1 vez por dia, calcula `fresh` (`now - session.createdAt < 600 s`) e `enrolled` (funcionário).
  - `getSessionOrNull` (mesma lógica, sem lançar) para Server Components.
  - `revokeAllSessions(userId: string): Promise<void>` (usado por bloqueio e por troca de credencial).

- [ ] **Step 1: Testes que falham.**
  - `enrollmentStatus`: cliente sempre inscrito; ADMIN sem TOTP e sem passkey → `missing` `["TOTP","PASSKEY"]` (e `PASSWORD_CHANGE` quando `mustChangePassword`); inscrito só com os três em dia.
  - Integração (sessões reais criadas pelo Better Auth, relógio injetado): sem cookie → `UNAUTHENTICATED`; cliente em rota `roles: ["ADMIN"]` → `FORBIDDEN`; **Review Focus 4**: cliente logado, depois `status = BLOCKED` no banco → a próxima chamada lança `ACCOUNT_BLOCKED`; depois de `revokeAllSessions` → `UNAUTHENTICATED`; perfil sem `profile_completed_at` → `PROFILE_INCOMPLETE`, e com `allowIncompleteProfile` passa; **Review Focus 3**: sessão de admin parada 30 min → `UNAUTHENTICATED`; ativa, com chamadas a cada 10 min, cai às 8 h; cliente com sessão de 29 dias e 23 h ainda vale e é estendida; sessão de cliente não grava a cada chamada (conferir pelo `updated_at`).
  - Funcionário sem inscrição → `ENROLLMENT_REQUIRED` (e passa com `allowUnenrolledStaff`); `fresh: true` só nos 10 primeiros minutos; `fresh` exigido numa sessão de 11 min → `STEP_UP_REQUIRED`.
  - `ANONYMIZED` não loga (o hook da Task 7 recusa a sessão nova) e uma sessão antiga é recusada como `ACCOUNT_BLOCKED`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar; `src/server/route.ts` passa a injetar o `requireSession` real. **Step 4:** PASS.
- [ ] **Step 5:** commit `feat: camada de sessão com papel, bloqueio, inscrição e step-up`.

> **Checkpoint de revisão 1 (Opus + `/security-review`)** depois da Task 8: infraestrutura e servidor de autenticação. Corrigir críticos e importantes antes da Parte C.

---

## PARTE C: Cliente

### Task 9: Cadastro do cliente (perfil)

**Files:**
- Create: `src/modules/clients/domain/{phone.ts, profile.ts}`, `src/modules/clients/application/complete-profile.ts`, `src/modules/clients/infra/client-repo.ts`, `src/modules/clients/index.ts`, `src/app/api/v1/me/route.ts`, `src/app/api/v1/me/profile/route.ts`
- Modify: `eslint.config.mjs` (proibir `@/shared/db*` em `src/app/**` e `src/components/**`), `tests/unit/lint-domain.test.ts`
- Test: `tests/unit/clients/phone.test.ts`, `tests/unit/clients/profile.test.ts`, `tests/integration/clients/profile.test.ts`

**Interfaces:**
- Produces: `normalizeBrPhone(raw: string): string | null` (aceita `(11) 91234-5678`, `11912345678`, `+55 11 91234-5678`; celular com 9 dígitos; devolve `+5511912345678`; qualquer outra coisa → `null`); `ProfileInput = z.strictObject({ name: string (trim, 2–80), phone: string (≤ 20), acceptTerms: z.literal(true), marketingOptIn: boolean })`; `TERMS_VERSION = "2026-12"`; `completeProfile(deps, input: { userId: string; name: string; phone: string; marketingOptIn: boolean }, now: Date): Promise<{ profileComplete: true }>` (grava `name`, `phone_e164`, `profile_completed_at`, `terms_accepted_at`, `terms_version`, `marketing_opt_in`; telefone inválido → `DomainError("VALIDATION_FAILED", { field: "phone" })`; só o próprio usuário — o `userId` vem da sessão); `GET /api/v1/me` → `{ id, name, email, role, profileComplete }`; `POST /api/v1/me/profile` com `withRoute({ auth: "client", allowIncompleteProfile: true, rateLimit: "profile", body: ProfileInput })`.

- [ ] **Step 1: Testes que falham.**
  - `normalizeBrPhone`: tabela de entradas válidas e inválidas (DDD inexistente `00`, 8 dígitos, letras, `+1 202...` → `null`, vazio).
  - Integração: perfil incompleto completa e `GET /me` passa a `profileComplete: true`; corpo com `role: "ADMIN"`, `status`, `email` ou `userId` → 400 e **nada** muda no banco; `acceptTerms: false` → 400; nome com 81 caracteres → 400; telefone inválido → 400 com o campo; 11ª chamada em 1 h → 429; sem sessão → 401; usuário `BLOCKED` → 403.
  - Lint: um arquivo de teste em `src/app/x/route.ts` que importa `@/shared/db/client` é recusado pelo `eslint.config.mjs`; importar `@/modules/clients` é aceito.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS. **Step 5:** commit `feat: cadastro do cliente com perfil e termos`.

### Task 10: Telas do cliente e E2E do login

**Files:**
- Create: `src/app/(public)/entrar/{page.tsx, login-form.tsx, copy.ts}`, `src/app/(cliente)/cadastro/{page.tsx, profile-form.tsx, copy.ts}`, `src/app/(cliente)/layout.tsx`, `src/app/(cliente)/perfil/page.tsx` (provisória: nome, e-mail e botão "Sair"; a tela real é da fase 3/6), `src/components/{TurnstileWidget.tsx, OtpInput.tsx}`, `tests/e2e/auth-client.spec.ts`
- Modify: `src/shared/security/headers.ts` (CSP: Turnstile), `tests/unit/shared/headers.test.ts`, `playwright.config.ts` (`EMAIL_DRIVER=file`, `EMAIL_OUTBOX_FILE`, `TURNSTILE_VERIFY_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY=stub`)

**Interfaces:**
- Produces: `/entrar` (passo 1: e-mail + Turnstile + "Receber código"; passo 2: `OtpInput` de 6 dígitos com `autocomplete="one-time-code"`, "Reenviar código" com contagem de 60 s, "Trocar e-mail"; textos de 07, 7.4; e-mail mascarado `d****@gmail.com`; erros "Código incorreto. Você ainda tem {n} tentativas.", "Esse código expirou. Peça um novo.", "Muitas tentativas. Tente de novo em {tempo}."); `/cadastro` (nome, WhatsApp com máscara, checkbox de termos obrigatório, checkbox de promoções desmarcado); `(cliente)/layout.tsx` verifica a sessão **no servidor** e redireciona para `/entrar` (sem sessão) ou `/cadastro` (perfil incompleto) — experiência, não segurança; `TurnstileWidget` em modo `stub` (só fora de produção, chave `"stub"`) entrega o token `"stub-token"` sem carregar script externo; em produção carrega o script oficial.
- CSP (produção): acrescenta `https://challenges.cloudflare.com` em `script-src`, `frame-src` e `connect-src`; `'strict-dynamic'` continua e o nonce se mantém. Teste unitário novo cobre os três domínios e que `script-src` segue sem `'unsafe-inline'`.

- [ ] **Step 1: Testes que falham** (E2E, celular e desktop, axe): primeiro acesso: `/entrar` → e-mail → o teste lê o código no arquivo de e-mails → digita → cai em `/cadastro` → preenche → chega em `/perfil` logado, mostrando o nome informado; "Sair" volta para `/entrar` e `/perfil` passa a redirecionar para `/entrar`; código errado mostra "Código incorreto" e o número de tentativas; sem JavaScript de terceiros carregado (nenhuma requisição para `challenges.cloudflare.com` em modo stub); `axe` sem violações em `/entrar` e `/cadastro`, tema claro; navegação só por teclado completa o fluxo; `autocomplete`/`inputmode` conforme 06, 6.4.
- [ ] **Step 2:** FAIL. **Step 3:** implementar com `frontend-design:frontend-design` apenas para estrutura e estados (sem identidade visual). **Step 4:** PASS (`test-runner`). **Step 5:** commit `feat: telas de login e cadastro do cliente`.

---

## PARTE D: Funcionários (admin e barbeiro)

### Task 11: Auditoria e saneamento

**Files:**
- Create: `src/modules/audit/domain/sanitize.ts`, `src/modules/audit/application/record-audit.ts`, `src/modules/audit/index.ts`
- Test: `tests/unit/audit/sanitize.test.ts`, `tests/integration/audit/record-audit.test.ts`

**Interfaces:**
- Produces: `sanitizeForAudit(value: unknown): unknown` (remove, em qualquer profundidade, chaves que casam `/password|senha|token|secret|code|otp|cookie|authorization/i`, troca por `"[removido]"`; limita a 20 KB serializado); `recordAudit(db: Db | Tx, entry: { actorId: string | null; actorKind: "CLIENT" | "ADMIN" | "BARBER" | "SYSTEM"; action: string; entity: string; entityId?: string; before?: unknown; after?: unknown; requestId?: string; ip?: string | null }, deps: { hmacSecret: string }): Promise<void>` (grava `ip_hash = hmacHex(secret, ip)`, nunca o IP).

- [ ] **Step 1: Testes que falham:** `sanitizeForAudit` remove `password`, `accessToken`, `backupCodes`, `otp` aninhados e dentro de arrays; mantém o resto; objeto gigante é truncado; integração: `recordAudit` grava `ip_hash` de 64 hex e **nenhuma coluna contém o IP puro**; o papel `app_runtime` consegue inserir e continua sem `UPDATE`/`DELETE`.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS. **Step 5:** commit `feat: auditoria com saneamento e ip em hash`.

### Task 12: Notificações de segurança e dispositivos conhecidos

**Files:**
- Create: `src/modules/auth/domain/device.ts`, `src/modules/auth/application/staff-notifier.ts`, `src/modules/auth/infra/device-repo.ts`
- Modify: `src/modules/auth/infra/auth-options.ts` (ganchos `after`)
- Test: `tests/unit/auth/device.test.ts`, `tests/integration/auth/staff-events.test.ts`

**Interfaces:**
- Produces: `parseDevice(userAgent: string | null): { browser: string; os: string; label: string }` (ex.: `"Chrome em Windows"`; `"Safari em iPhone"`; `"Firefox em Linux"`; `"Chrome em Android"`; desconhecido → `"Dispositivo desconhecido"`); `deviceFingerprint(secret: string, d: { browser: string; os: string }): string` (HMAC); `interface StaffNotifier { newDevice(i: { userId: string; email: string; label: string; at: Date }): Promise<void>; securityChange(i: { userId: string; email: string; what: "PASSWORD" | "PASSKEY_ADDED" | "PASSKEY_REMOVED" | "TWO_FACTOR_ENABLED" | "TWO_FACTOR_DISABLED" | "RECOVERY_CODES"; at: Date }): Promise<void> }` com `EmailStaffNotifier` (e-mail de **texto puro** pelo `EmailSender`, kinds `admin_new_device`/`admin_security_change`, assunto de 08, 8.1; sem IP completo; as versões React Email chegam na fase 4).
- Ganchos `after` do Better Auth: ao **criar sessão de funcionário**, grava/atualiza `known_devices`; dispositivo novo gera `newDevice` **exceto no primeiro login** (nenhum dispositivo conhecido ainda) e um registro de auditoria `auth.new_device`; nos caminhos `/change-password`, `/two-factor/enable`, `/two-factor/disable`, `/two-factor/generate-backup-codes`, `/passkey/verify-registration`, `/passkey/delete-passkey` com sucesso: `securityChange` + auditoria. Login de funcionário (sucesso e falha) e todos os eventos acima vão para `audit_log` (05, 5.12).

- [ ] **Step 1: Testes que falham:** `parseDevice` com User-Agents reais de Chrome/Windows, Safari/iPhone, Firefox/Linux, Chrome/Android e `null`; mesmo navegador em versão diferente → mesmo fingerprint; integração: primeiro login de um ADMIN → nenhum e-mail de dispositivo novo, 1 linha em `known_devices`; segundo login com outro User-Agent → 1 e-mail `admin_new_device` (texto traz "Chrome em Windows", **não** traz IP); login repetido no mesmo dispositivo → sem e-mail; troca de senha → e-mail `admin_security_change`; falha de login de funcionário → auditada (`auth.login_failed`) **sem** o valor da senha; login de cliente **não** gera alerta de dispositivo.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS. **Step 5:** commit `feat: alertas de dispositivo novo e mudanças de segurança de funcionários`.

### Task 13: Criação de funcionário pela linha de comando

**Files:**
- Create: `scripts/admin-create.ts`, `src/modules/auth/application/staff-bootstrap.ts`
- Modify: `package.json` (`admin:create`)
- Test: `tests/integration/auth/staff-bootstrap.test.ts`

**Interfaces:**
- Produces: `createStaffUser(deps: { db: Db; hashPassword: (plain: string) => Promise<string>; random: (bytes: number) => Uint8Array; audit: typeof recordAudit }, input: { email: string; name: string; role: StaffRole }): Promise<{ userId: string; bootstrapPassword: string }>` (e-mail normalizado; recusa e-mail já existente com `DomainError("VALIDATION_FAILED")`; cria `user` (`emailVerified: true`, `role`, `status ACTIVE`, `must_change_password: true`, `profile_completed_at` agora) e a conta `credential` com o hash da senha provisória de 24 caracteres base62; registra `staff.created` na auditoria). `pnpm admin:create --email x --name "Nome" --role ADMIN|BARBER`: valida os argumentos com Zod, imprime a senha provisória **uma vez** com o aviso para trocar no primeiro acesso, recusa `--role CLIENT`, e **recusa rodar** se `DATABASE_URL` não for local ou se `ALLOW_STAFF_CREATE` não estiver definido quando `NODE_ENV=production`.

- [ ] **Step 1: Testes que falham:** cria ADMIN e BARBER; o `account.password` é um hash (não é igual à senha provisória) e o Better Auth aceita o login com ela; o usuário recém-criado cai em `ENROLLMENT_REQUIRED` na camada de sessão (Task 8); e-mail duplicado (com outra caixa) → erro e nada criado; `--role CLIENT` ou papel inválido → erro; a senha provisória tem 24 caracteres e duas execuções geram senhas diferentes; **o papel nunca vem de um endpoint**: `POST /api/auth/admin/create-user` e `/admin/set-role` seguem 404; a auditoria `staff.created` existe e **não** contém a senha.
- [ ] **Step 2:** FAIL. **Step 3:** implementar (o hash usa o do próprio Better Auth: `(await auth.$context).password.hash`). **Step 4:** PASS. **Step 5:** commit `feat: criação de funcionário pela linha de comando`.

### Task 14: Telas de funcionário e E2E (senha, TOTP, passkey, recuperação)

**Files:**
- Create: `src/app/admin/entrar/{page.tsx, admin-login-form.tsx, copy.ts}`, `src/app/admin/seguranca/{page.tsx, enrollment-wizard.tsx, copy.ts}`, `src/app/admin/layout.tsx`, `tests/helpers/totp.ts`, `tests/e2e/auth-staff.spec.ts`

**Interfaces:**
- Produces: `/admin/entrar`: botão "Entrar com passkey" (principal) e o formulário "senha + código do app" (Turnstile); `/admin/seguranca` (assistente em 4 passos: trocar a senha provisória → ativar o app autenticador e mostrar os 10 códigos de recuperação **uma vez** → cadastrar a passkey → pronto; lista as passkeys e as sessões, "Encerrar todas as outras"; ações sensíveis pedem sessão fresca e, se vencida, levam a "Confirme sua identidade" que reautentica); `admin/layout.tsx` verifica sessão e papel no servidor e manda funcionário não inscrito para `/admin/seguranca`. `tests/helpers/totp.ts`: gerador RFC 6238 (HMAC-SHA1, 6 dígitos, 30 s) com `node:crypto`, só para testes.

- [ ] **Step 1: Testes que falham** (E2E com **autenticador virtual WebAuthn** via CDP, `rpID` = `localhost`; o ADMIN é criado pelo `createStaffUser` num `globalSetup`): senha provisória → é forçado a trocar; sem concluir a inscrição, qualquer `/admin/*` redireciona para `/admin/seguranca` e a API de staff responde 403 `ENROLLMENT_REQUIRED`; ativa o TOTP com o código gerado por `totp.ts`; recebe 10 códigos de recuperação e **um** deles faz login depois de usado uma vez (o segundo uso falha); cadastra a passkey; faz logout e entra **só com a passkey**; entra por senha + TOTP; código TOTP errado repetido leva a 429 do `admin-login`; ação sensível com sessão de 11 min pede reautenticação; sessão ociosa por mais de 30 min (relógio do servidor de teste adiantado por variável de teste isolada) cai; `axe` sem violações nas duas telas; tudo por teclado.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS (`test-runner`). **Step 5:** commit `feat: telas de login e inscrição de funcionários com passkey e totp`.

> **Checkpoint de revisão 2 (Opus + `/security-review`)** depois da Task 14.

---

## PARTE E: Fechamento

### Task 15: Suíte de segurança da 5.13 e documentação

**Files:**
- Create: `tests/integration/security/matrix.test.ts`, `docs/seguranca/asvs-checklist.md` (início)
- Modify: `docs/especificacao/05-autenticacao-e-seguranca.md` (5.3: senha provisória e inscrição; 5.4: política de sessão e `__Host-`; 5.5: limitador e o cabeçalho de IP; 5.13), `docs/especificacao/04-backend-api.md` (`ENROLLMENT_REQUIRED`), `docs/especificacao/10-operacao.md` (checklist: confirmar o cabeçalho `x-nf-client-connection-ip` e o `__Host-` no deploy real), `docs/superpowers/plans/2026-12-01-roteiro.md` (mover "trava por cliente" e `excludeId` para a fase 3; marcar o que a fase 2 resolveu)

- [ ] **Step 1: Teste da matriz** (`it.each` sobre a matriz de permissões de 5.7 contra o `requireSession`): para cada papel (visitante, `CLIENT`, `BARBER`, `ADMIN`) e cada tipo de rota (`public`, `client`, `barber`, `admin`), o resultado esperado; todos os itens de 5.13 que dependem só de autenticação têm um teste nomeado (`it("5.13: …")`) apontando para o teste da task que o cobre — o teste falha se algum item da lista não existir (guarda de cobertura da lista).
- [ ] **Step 2:** FAIL. **Step 3:** completar o que faltar e atualizar a documentação. **Step 4:** PASS. **Step 5:** commit `docs: segurança da fase 2 na especificação e matriz de permissões testada`.

### Task 16: Verificação final da fase

- [ ] **Step 1:** `test-runner`: `pnpm lint && pnpm typecheck && pnpm test --coverage && pnpm test:int && pnpm test:e2e`. Esperado: tudo verde, 100% de cobertura em `domain/`.
- [ ] **Step 2:** Opus: `superpowers:requesting-code-review` do conjunto da fase + `/security-review`; corrigir críticos e importantes com teste que falha antes (uma rodada); menores vão para o registro.
- [ ] **Step 3:** `superpowers:verification-before-completion`; CI do último push verde (incluindo `security`/gitleaks); escrever `docs/superpowers/plans/2026-12-01-fase-2-registro.md` (como o da fase 1).
- [ ] **Step 4:** próximo: plano da fase 3 (agendamento), já com a trava por cliente e o `excludeId`.

## O que você precisa providenciar, e quando

| Quando | O quê |
|---|---|
| Para rodar o plano | Nada: os testes usam Redis em memória, e-mail e CAPTCHA simulados |
| Antes do deploy (fase 7) | Conta **Upstash** (Redis) e **Cloudflare Turnstile** (chaves do site); o domínio e o Resend continuam sendo da fase 4 |
| No deploy | Confirmar o cabeçalho `x-nf-client-connection-ip` na Netlify (a documentação oficial não o descreve; só o fórum) e o comportamento dos cookies `__Host-` |
