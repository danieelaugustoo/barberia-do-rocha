# 02. Arquitetura

## 2.1 Stack

| Camada | Tecnologia | Por quê |
|---|---|---|
| Framework | **Next.js (App Router) + React + TypeScript** (`strict`, `noUncheckedIndexedAccess`) | Front e back num projeto e num deploy; o servidor guarda segredos e regras |
| Runtime | Node.js LTS (rotas no runtime `nodejs`, não `edge`) | Driver Postgres com transações interativas |
| Gerenciador de pacotes | **pnpm** com lockfile versionado | Rápido; não roda scripts de instalação de dependências por padrão |
| UI | **Tailwind CSS + shadcn/ui** (Radix) | Componentes acessíveis, copiados para o repositório (sem dependência opaca) |
| Formulários | **React Hook Form + Zod** | O mesmo schema valida no cliente e no servidor |
| Dados no cliente | **TanStack Query**, só nas telas interativas (agendar, agenda admin) | Cache, retry e invalidação sem reinventar |
| Datas | **date-fns** + **@date-fns/tz** | Fuso explícito, funções puras, tree-shaking |
| Banco | **PostgreSQL** (Neon), versão 16 ou superior | Exclusion constraints, transações, PITR |
| ORM / migrations | **Drizzle ORM + drizzle-kit** | SQL explícito e tipado; migrations em SQL revisáveis |
| Driver | `pg` (node-postgres) com a URL *pooled* do Neon | Transações interativas (o driver HTTP não serve) |
| Autenticação | **Better Auth** (plugins: email OTP, two-factor, passkey, admin; HIBP e captcha se disponíveis na versão) | Auth completa sem cripto caseira |
| E-mail | **Resend + React Email** | Templates em React, idempotency key |
| Rate limiting | **Upstash Redis** + `@upstash/ratelimit` | Contador compartilhado entre funções serverless |
| CAPTCHA | **Cloudflare Turnstile** | Invisível, grátis, sem rastreamento de anúncios |
| Logs | **pino** (JSON) | Estruturado, rápido, com redaction |
| Erros | **Sentry** | Alertas e stack traces sem dados pessoais |
| Testes | **Vitest**, **Playwright**, **@axe-core/playwright** | Ver `09-qualidade-e-testes.md` |
| Scripts em TypeScript | **tsx** (devDependency) | Roda seeds e scripts com o alias `@/`. Aprovado pelo dono em dez/2026 |
| Hospedagem | **Netlify** (adaptador oficial do Next.js) + Scheduled Functions | Plano Free permite uso comercial |

Use sempre as versões estáveis mais recentes e **confira a documentação atual** de cada uma antes de configurar. Dependência fora desta tabela exige justificativa e minha aprovação.

## 2.2 Estilo: monólito modular

Um único app Next.js, dividido por **módulos de domínio**. Nada de microserviços, filas externas ou event bus.

| Módulo | Responsabilidade |
|---|---|
| `pricing` | Regras de preço, `quote()` |
| `subscriptions` | Períodos do plano, créditos |
| `scheduling` | Disponibilidade, atendimentos, ciclo de vida |
| `clients` | Perfil, bloqueio, exportação e exclusão (LGPD) |
| `notifications` | Outbox, templates, envio |
| `settings` | Configurações, horários, folgas |
| `reports` | Resumo mensal |
| `audit` | Log de auditoria |
| `auth` | Integração com o Better Auth, papéis, step-up |

### Camadas dentro de cada módulo

```
modules/<modulo>/
  domain/        funções puras e tipos. Sem I/O, sem Date.now(), sem import de infra.
  application/   casos de uso: orquestram domínio + repositórios + outbox, controlam a transação.
  infra/         repositórios Drizzle, adaptadores externos (Resend, Redis).
  index.ts       API pública do módulo (só o que outros módulos podem usar).
```

**Regras de dependência**, verificadas por lint (`eslint-plugin-boundaries` ou `dependency-cruiser`):
- `domain` não importa nada de `application`, `infra`, `next`, `react` nem do banco.
- `app/` (rotas e telas) só chama `application` via `index.ts` do módulo; nunca `infra` direto.
- Um módulo só importa outro pelo `index.ts`.
- Componentes React nunca acessam o banco nem contêm regra de negócio.

## 2.3 Estrutura de pastas

```
.
├── CLAUDE.md
├── docs/
│   ├── especificacao.md, especificacao/
│   ├── adr/                      ADR-001-stack.md, ...
│   ├── seguranca/                asvs-checklist.md, modelo-de-ameacas.md
│   └── runbooks/                 incidente.md, restaurar-backup.md, rotacionar-segredos.md
├── db/
│   ├── migrations/               SQL gerado pelo drizzle-kit + SQL manual (constraints, grants)
│   └── seed/                     dev.ts (dados falsos), base.ts (settings, regras, barbeiro)
├── emails/                       templates React Email
├── netlify/functions/            scheduled functions (só chamam casos de uso)
├── public/                       ícones, manifest assets
├── scripts/                      admin-create.ts, backup-check.ts
├── src/
│   ├── app/
│   │   ├── (public)/             landing, entrar, privacidade, termos
│   │   ├── (cliente)/            agendar, meus-agendamentos, perfil, cadastro
│   │   ├── admin/                painel
│   │   ├── api/v1/               route handlers
│   │   ├── api/auth/[...all]/    Better Auth
│   │   ├── api/health/
│   │   ├── manifest.ts, robots.ts, sitemap.ts
│   │   └── layout.tsx, error.tsx, not-found.tsx, global-error.tsx
│   ├── modules/                  ver 2.2
│   ├── shared/
│   │   ├── env.ts                validação Zod das variáveis
│   │   ├── db/                   cliente, schema Drizzle, transação
│   │   ├── http/                 withRoute(), problem+json, idempotência
│   │   ├── auth/                 sessão, papéis, step-up
│   │   ├── ratelimit/
│   │   ├── time/                 Clock, toLocal, fuso
│   │   ├── money/                formatBRL
│   │   ├── logger/
│   │   └── errors/               DomainError e catálogo de códigos
│   ├── components/
│   │   ├── ui/                   shadcn (gerado)
│   │   └── ...                   componentes compartilhados do app
│   └── styles/tokens.css         design tokens (ver 07)
├── tests/
│   ├── integration/
│   ├── e2e/
│   └── fixtures/                 fábricas com dados falsos
├── netlify.toml
└── .env.example                  só nomes, sem valores
```

## 2.4 Padrões transversais

| Padrão | Onde está definido |
|---|---|
| Pipeline de rota `withRoute()` (origem, sessão, papel, rate limit, Zod, idempotência, erros, log) | `04-backend-api.md` 4.1 |
| Erros RFC 9457 (Problem Details) + catálogo de códigos | `04-backend-api.md` 4.3 |
| Idempotência (`Idempotency-Key`) | `04-backend-api.md` 4.4 |
| Outbox transacional para e-mail | `08-notificacoes.md` |
| Exclusion constraint contra horário duplo | `03-banco-de-dados.md` 3.4 |
| Crédito atômico | `03-banco-de-dados.md` 3.4 |
| Relógio injetável (`Clock`) | Todo caso de uso recebe `clock.now()`; testes congelam o tempo |
| Variáveis de ambiente validadas | `src/shared/env.ts` com Zod; o app não sobe se faltar alguma; segredos só em módulos `server-only` |

## 2.5 Decisões de arquitetura (viram ADRs na fase 0)

| ADR | Decisão | Alternativa descartada e por quê |
|---|---|---|
| 001 | Stack da tabela 2.1 | React SPA + API separada: dois deploys, segredos expostos ao navegador |
| 002 | Monólito modular | Microserviços: complexidade sem benefício neste tamanho |
| 003 | **MVP sem Server Actions**: leituras em Server Components chamando `application`; escritas só via `/api/v1` | Server Actions: endpoints implícitos, mais difíceis de proteger com idempotência, rate limit e auditoria de forma uniforme |
| 004 | Idempotência por chave na mesma transação da escrita | Tabela com estado `PROCESSING`: mais estados e mais casos de borda |
| 005 | Outbox no Postgres + Scheduled Function | Fila externa (QStash, SQS): mais um serviço e mais um segredo |
| 006 | Login do cliente sem senha (código por e-mail); admin com passkey/TOTP | Senha para cliente: atrito e risco de reuso de senha |
| 007 | Modelo de ameaças (`05-autenticacao-e-seguranca.md` 5.6) | — |
| 008 | Drizzle | Prisma: menos controle do SQL das constraints; escolha aceitável se justificada |
