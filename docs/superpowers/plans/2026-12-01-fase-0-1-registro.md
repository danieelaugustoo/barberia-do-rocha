# Registro das fases 0 e 1

Resultado da execução do plano `2026-12-01-fase-0-1-fundacao-e-dominio.md` (13 tarefas) e da revisão final do código por um revisor independente (Opus).

## Estado
- Tarefas 1 a 13 concluídas; 173 testes unitários (100% de cobertura nas regras de negócio), 48 de integração (Postgres real) e 8 de E2E.
- Revisão final: 1 achado crítico, 11 importantes e vários menores. **Crítico e importantes corrigidos** (commits `sec: cadastro por senha desligado...`, `fix: horas do postgres...`, `sec: migrator dono do schema...`), cada um com teste que falhava antes.
- O CI do último push precisa estar verde na aba Actions do GitHub antes de começar a fase 2.

## O que a revisão achou e foi corrigido
| # | Problema | Correção |
|---|---|---|
| C1 | Cadastro por senha estava aberto: um atacante registraria o e-mail da vítima com a senha dele (conta pré-criada). Reproduzido: o cadastro respondeu 200 e criou usuário | `disableSignUp: true` e plugin de senha vazada (HIBP) |
| I1 | Hora vinda do Postgres (`08:00:00`) quebrava o prazo de cancelamento | Comparação em minutos; `localToUtc` aceita segundos |
| I2 | Mensalista em dezembro recebia o motivo "ainda sem plano" (falso) | Em mês sem plano o motivo é sempre "o plano não vale" |
| I3 | Dava para concluir ou marcar falta num atendimento futuro | Só a partir do início; admin só cancela antes do início |
| I4 | Papel de suporte lia tokens de sessão e hash de senha | Migration 0003 retira o acesso a `session`, `account`, `verification`, `two_factor`, `passkey` |
| I5 | Lint de pureza do domínio tinha furos (relógio, env, fs) | Regras reforçadas e testadas com o ESLint real |
| I6 | Rotas `/api` e 404 sem headers de segurança | Headers estáticos em `next.config.ts` |
| I7 | Lembrete de Dia das Mães/Pais só na véspera | Aparece nos 7 dias anteriores |
| I8 | Usuário de migração nunca exercitado (deploy real falharia) | Migrations rodam como `app_migrator`, dono do schema |
| I9 | Plugin admin abria criar admin, trocar papel, impersonar | Endpoints desligados (`disabledPaths`) |
| I10 | CI só em push (PRs do Dependabot sem CI) | Gatilho `pull_request` |
| I11 | Nome, e-mail e imagem do usuário sem limite | `varchar` 120 / 254 / 2048 (migration 0004) |

## Menores adiados (não bloqueiam a fase 2)
- `cancelDeadline` pode ficar mais frouxo que "N horas antes" se `cancelHoursBefore` > 8 (usar o menor dos dois prazos).
- Ids das tabelas do Better Auth são v4; a especificação pede v7 (`generateId` aceita função).
- Schema vs especificação 03: faltam `updated_at` em `subscription_periods`, `price_rules`, `barbers`, `services`; índices `price_rules WHERE active` e `user(phone_e164)`; `cancelled_by`/`cancel_reason` não são exigidos junto com `cancelled_at`.
- Seed de dev: sem transação; a guarda confere a URL passada e não a conexão usada; em dezembro não cria planos do mês.
- Teste do caso 30 não cobre literalmente 119 min; `checkout` do CI sem `persist-credentials: false`; `sslmode=verify-full` em produção (fase 7).

## Decisões tomadas pelo executor (para o dono revisar)
- **Histórico reescrito uma vez**, a pedido do dono, para todos os commits saírem na conta dele (noreply do GitHub). A regra de identidade agora está no `CLAUDE.md`.
- `eslint-plugin-boundaries` v7 trocado por `no-restricted-imports` + convenção de imports (a revisão apontou furos, já corrigidos).
- `middleware.ts` virou `src/proxy.ts` (Next 16); `cacheComponents` removido (conflita com CSP por nonce).
- CSP: `style-src-attr 'unsafe-inline'` (next/image e Radix emitem `style=""`); scripts seguem estritos. Sem `upgrade-insecure-requests` (HSTS cobre).
- IDs: domínio usa UUID v7 gerado no app; tabelas do Better Auth usam uuid v4.
- **gitleaks** marcou 3 strings fictícias de teste (`tests/integration/auth.test.ts`, commit `addc14b`, regra `generic-api-key`) como possíveis chaves. Os valores agora são gerados em tempo de execução, e os 3 achados históricos ficam no `.gitleaksignore` com a impressão digital exata (commit:arquivo:regra:linha). Nenhum controle foi desligado.
- Colunas `banned*` do plugin admin ficam sem uso (nosso bloqueio é `status = BLOCKED`); na fase 2 precisam ficar sincronizadas ou desligadas.

## Decisões que dependem do dono
1. **`tsx`** (devDependency, roda os seeds) **não está na tabela de dependências da especificação** e o `CLAUDE.md` exige aprovação. Aprovar, ou trocar por `node --experimental-strip-types`.
2. `app_readonly` ainda lê `user`, `idempotency_keys` e `email_outbox` (dados pessoais úteis ao suporte). Restringir mais?
3. Cada push na `main` publica em produção quando a Netlify estiver ligada. Reavaliar perto do lançamento (ver `CLAUDE.md`, Git).

## Próximo passo
Plano detalhado da fase 2 (autenticação), incorporando a seção "Pendências herdadas da revisão da fase 1" do `2026-12-01-roteiro.md`.
