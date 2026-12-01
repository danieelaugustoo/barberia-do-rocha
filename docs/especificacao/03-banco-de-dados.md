# 03. Banco de dados

PostgreSQL (Neon), 16 ou superior. Schema em Drizzle; constraints que o Drizzle não expressa (exclusion, checks complexos, grants) vão em **migrations SQL manuais**, revisadas linha a linha.

## 3.1 Convenções

- Tabelas e colunas em `snake_case`, tabelas no plural (exceto as do Better Auth, que seguem o padrão da biblioteca).
- **IDs:** `uuid`, gerados na aplicação como **UUID v7** (ordenáveis por tempo, sem expor contagem).
- **Datas e horas:** `timestamptz`, sempre em UTC. Datas puras do calendário (`starts_on`, `month`) em `date`. Horários de funcionamento em `time` (hora local).
- **Dinheiro:** `integer` em centavos, com `CHECK (... >= 0)`.
- **Enums:** tipos `enum` do Postgres criados por migration.
- Toda tabela de domínio tem `created_at timestamptz NOT NULL DEFAULT now()` e, se mutável, `updated_at`.
- Nada de `ON DELETE CASCADE` em dados de domínio: exclusão é explícita no caso de uso (LGPD faz anonimização, ver 3.7).
- Texto livre sempre com limite: `varchar(n)` ou `CHECK (char_length(x) <= n)`.

## 3.2 Enums

| Enum | Valores |
|---|---|
| `user_role` | `CLIENT`, `BARBER`, `ADMIN` |
| `user_status` | `ACTIVE`, `BLOCKED`, `ANONYMIZED` |
| `appointment_status` | `CONFIRMED`, `CANCELLED`, `COMPLETED`, `NO_SHOW` |
| `payment_kind` | `SINGLE`, `PLAN_CREDIT` |
| `actor_kind` | `CLIENT`, `ADMIN`, `BARBER`, `SYSTEM` |
| `subscription_status` | `AWAITING_PAYMENT`, `PAID`, `CANCELLED` |
| `payment_status` | `NOT_APPLICABLE`, `PENDING`, `PAID` |
| `calendar_override_kind` | `CLOSE_DAY`, `OPEN_HOLIDAY` |
| `outbox_status` | `PENDING`, `SENT`, `FAILED`, `DEAD` |

## 3.3 Tabelas

### Autenticação (geradas pelo Better Auth)
`user`, `session`, `account`, `verification`, `two_factor`, `passkey`, nos nomes e colunas que a CLI do Better Auth gerar para a versão em uso. **Campos extras no `user`:**

| Coluna | Tipo | Regra |
|---|---|---|
| `role` | `user_role` | `NOT NULL DEFAULT 'CLIENT'` |
| `status` | `user_status` | `NOT NULL DEFAULT 'ACTIVE'` |
| `phone_e164` | `varchar(16)` | `NULL` até completar o cadastro; `CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$')` |
| `profile_completed_at` | `timestamptz` | `NULL` = precisa completar o cadastro |
| `terms_accepted_at` | `timestamptz` | Obrigatório para agendar |
| `terms_version` | `varchar(20)` | Versão aceita dos termos/política |
| `marketing_opt_in` | `boolean` | `NOT NULL DEFAULT false` |
| `last_activity_at` | `timestamptz` | Para a retenção (`retention_months`, 12) |

O e-mail é único e guardado normalizado (minúsculas, sem espaços).

### `barbers`
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `user_id` | uuid | FK `user.id`, `NULL` se o barbeiro não usa o sistema |
| `display_name` | varchar(60) | NOT NULL |
| `active` | boolean | NOT NULL DEFAULT true |

### `services`
`id`, `name varchar(80)`, `duration_minutes smallint CHECK (duration_minutes BETWEEN 10 AND 240)`, `active`. Seed: um serviço, "Corte + barba + sobrancelha", 50 min.

### `schedule_blocks` (agenda da semana, montada pelo barbeiro)
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `barber_id` | uuid | FK, NOT NULL |
| `date` | date | Data local do dia aberto |
| `start_time`, `end_time` | time | Hora local; `CHECK (end_time > start_time)` |
| `created_by` | uuid | FK `user.id` |

Vários períodos no mesmo dia representam o almoço. Exclusion constraint impede períodos sobrepostos do mesmo barbeiro na mesma data. Índice `(barber_id, date)`. Não existe grade fixa semanal: "Copiar semana anterior" lê os blocos da semana anterior e grava blocos novos.

### `time_off` (bloqueio parcial dentro de um dia aberto)
`id`, `barber_id uuid NULL` (NULL = barbearia inteira), `period tstzrange NOT NULL`, `reason varchar(120)`, `created_by`. Índice GiST em `period`. Dia inteiro fechado usa `calendar_overrides`.

### `calendar_overrides` (exceções ao calendário de 1.9)
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `date` | date | Data local |
| `kind` | calendar_override_kind | `CLOSE_DAY` (fecha qualquer dia) ou `OPEN_HOLIDAY` (reabre um feriado) |
| `reason` | varchar(120) | Obrigatório |
| `created_by`, `created_at` | | |

`UNIQUE (date)`. Os feriados em si não ficam no banco: são calculados pelas regras do módulo `calendar`.

### `price_rules`
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `service_id` | uuid | FK |
| `label` | varchar(60) | Ex.: "Padrão", "Dezembro" |
| `price_cents` | integer | `CHECK (price_cents >= 0)` |
| `plan_allowed` | boolean | NOT NULL |
| `priority` | smallint | NOT NULL DEFAULT 0 |
| `starts_on`, `ends_on` | date | Ambos NULL ou ambos preenchidos, com `ends_on >= starts_on` |
| `recurring_month` | smallint | `NULL` ou 1–12 |
| `active` | boolean | NOT NULL DEFAULT true |

`CHECK`: não pode ter intervalo de datas **e** mês recorrente ao mesmo tempo. Regra sem nenhum dos dois = regra padrão; só pode existir **uma** padrão ativa por serviço (índice único parcial).

### `settings` (linha única)
`id smallint PRIMARY KEY CHECK (id = 1)` mais colunas tipadas: `plan_price_cents` (8500), `plan_credits` (4), `plan_payment_due_day` (10), `service_duration_minutes` (50), `slot_step_minutes` (50), `min_lead_minutes` (120), `max_advance_days` (30), `cancel_hours_before` (5), `cancel_earliest_time` (time, 08:00), `cancel_previous_day_time` (time, 22:00), `max_bookings_per_week` (2), `max_bookings_per_day_per_client` (1), `closed_weekdays` (`smallint[]`, `{0}`), `noshow_alert_threshold` (2), `noshow_alert_window_days` (90), `completion_correction_days` (7), `retention_months` (12), `reminder_hours_before` (24), `daily_summary_time` (time, 07:00), `otp_daily_cap` (40), `business_name`, `business_address`, `business_whatsapp_e164`, `updated_at`, `updated_by`. Cada coluna com `CHECK` de faixa razoável (ex.: `min_lead_minutes BETWEEN 0 AND 1440`).

### `subscription_periods`
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `user_id` | uuid | FK, NOT NULL |
| `month` | date | Sempre o dia 1: `CHECK (extract(day FROM month) = 1)` |
| `status` | subscription_status | NOT NULL. `AWAITING_PAYMENT` ao ativar; `PAID` ao marcar pago |
| `price_cents` | integer | Snapshot do preço do plano |
| `credits_total` | smallint | Snapshot (padrão 4) |
| `credits_used` | smallint | `NOT NULL DEFAULT 0`, `CHECK (credits_used BETWEEN 0 AND credits_total)` |
| `paid_at` | timestamptz | Preenchido ao marcar como pago |
| `marked_paid_by` | uuid | FK `user.id` (admin) |
| `activated_by`, `activated_at` | | Quem ativou e quando |
| `cancelled_at`, `cancelled_by` | | |

`UNIQUE (user_id, month)`.

### `appointments`
| Coluna | Tipo | Regra |
|---|---|---|
| `id` | uuid | PK |
| `client_id` | uuid | FK `user.id`, NOT NULL |
| `barber_id` | uuid | FK, NOT NULL |
| `service_id` | uuid | FK, NOT NULL |
| `starts_at`, `ends_at` | timestamptz | `CHECK (ends_at > starts_at)` |
| `status` | appointment_status | NOT NULL DEFAULT `CONFIRMED` |
| `payment_kind` | payment_kind | NOT NULL |
| `price_cents` | integer | `CHECK (price_cents >= 0)` |
| `price_rule_id` | uuid | FK, NOT NULL |
| `subscription_period_id` | uuid | FK, NULL |
| `created_by_kind` | actor_kind | `CLIENT` ou `ADMIN` |
| `created_by` | uuid | FK `user.id` |
| `payment_status` | payment_status | NOT NULL. `PAID`/`PENDING` só em avulso concluído |
| `paid_at`, `paid_marked_by` | | Quem registrou o recebimento |
| `admin_note` | varchar(500) | Visível só para admin e barbeiro |
| `cancelled_at`, `cancelled_by`, `cancel_reason varchar(200)` | | Preenchidos juntos |
| `status_changed_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | |

`CHECK`s de coerência:
- `(payment_kind = 'PLAN_CREDIT') = (subscription_period_id IS NOT NULL)`
- `payment_kind <> 'PLAN_CREDIT' OR price_cents = 0`
- `(status = 'CANCELLED') = (cancelled_at IS NOT NULL)`
- `payment_status = 'NOT_APPLICABLE' OR (payment_kind = 'SINGLE' AND status = 'COMPLETED')`

## 3.4 Integridade sob concorrência

### Nunca dois atendimentos sobrepostos no mesmo barbeiro
```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE appointments ADD CONSTRAINT appointments_no_overlap
  EXCLUDE USING gist (
    barber_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
  ) WHERE (status <> 'CANCELLED');
```
A violação (SQLSTATE `23P01`) vira o erro `SLOT_TAKEN` (409). Intervalo `[)`: um atendimento que termina às 10h40 não conflita com outro que começa às 10h40.

### Crédito atômico, sem corrida
```sql
UPDATE subscription_periods
   SET credits_used = credits_used + 1
 WHERE id = $1 AND status IN ('AWAITING_PAYMENT', 'PAID') AND credits_used < credits_total
RETURNING id;
```
A regra do dia 10 (`creditsUsable`) é verificada pelo domínio antes; o `UPDATE` garante a corrida. Nenhuma linha retornada = sem crédito, e o atendimento vira `SINGLE`. O `CHECK` de `credits_used` é a segunda barreira. A devolução faz `credits_used - 1` na mesma transação do cancelamento.

### Transações
- Criar e cancelar atendimento: uma transação com isolamento `READ COMMITTED` (as constraints garantem a correção), contendo atendimento, crédito, chave de idempotência, outbox e auditoria.
- Transações curtas: nada de chamada HTTP externa (Resend, Redis) dentro delas.

## 3.5 Tabelas de suporte

### `idempotency_keys`
`user_id uuid`, `key uuid`, `endpoint varchar(100)`, `request_hash char(64)` (SHA-256 do corpo canônico), `response_status smallint`, `response_body jsonb`, `created_at`, `expires_at` (24h). `PRIMARY KEY (user_id, key)`. Uso em `04-backend-api.md` 4.4.

### `email_outbox`
`id uuid`, `kind varchar(40)`, `dedupe_key varchar(120) UNIQUE` (ex.: `reminder:<appointment_id>`), `to_email varchar(254)`, `payload jsonb` (sem dados além do necessário para o template), `status outbox_status`, `attempts smallint`, `next_attempt_at timestamptz`, `last_error varchar(500)` (sem dados pessoais), `provider_message_id`, `created_at`, `sent_at`. Índice parcial `(next_attempt_at) WHERE status IN ('PENDING','FAILED')`.

### `audit_log` (append-only)
`id bigint GENERATED ALWAYS AS IDENTITY`, `actor_id uuid NULL`, `actor_kind actor_kind`, `action varchar(60)` (ex.: `price_rule.updated`), `entity varchar(40)`, `entity_id uuid`, `before jsonb`, `after jsonb` (sem segredos; dados pessoais só o necessário), `request_id`, `ip_hash char(64)` (HMAC do IP com segredo, nunca o IP puro), `created_at`. Índices: `(entity, entity_id)`, `(created_at DESC)`.

## 3.6 Índices

| Tabela | Índice | Para |
|---|---|---|
| appointments | `(barber_id, starts_at)` | Agenda e disponibilidade |
| appointments | `(client_id, starts_at DESC)` | Meus agendamentos |
| appointments | parcial `(starts_at) WHERE status = 'CONFIRMED'` | Lembretes e fechamento do dia |
| appointments | parcial `(client_id) WHERE payment_status = 'PENDING'` | Pendências na ficha e no relatório |
| schedule_blocks | `(barber_id, date)` | Disponibilidade e montagem da semana |
| subscription_periods | `UNIQUE (user_id, month)` | Busca do período do mês |
| user | `UNIQUE (email)`; `(phone_e164)` | Login; busca no admin |
| price_rules | parcial `WHERE active` | Resolução de preço |

Busca de clientes no admin por nome: `pg_trgm` com índice GIN em `name`, só se a busca simples ficar lenta (medir primeiro).

## 3.7 Permissões (privilégio mínimo)

| Papel no banco | Pode | Não pode |
|---|---|---|
| `app_migrator` | DDL; **dono do schema `public`**; pode criar schemas e extensões confiáveis (`db/roles.sql`) | Usado só no deploy; nunca pela aplicação em execução. As migrations rodam como ele (os testes de integração também) |
| `app_runtime` | `SELECT, INSERT, UPDATE, DELETE` nas tabelas de domínio; `SELECT, INSERT` em `audit_log` | DDL, `TRUNCATE`, `UPDATE`/`DELETE` em `audit_log` |
| `app_readonly` | `SELECT`, **exceto** `session`, `account`, `verification`, `two_factor` e `passkey` (tokens, hash de senha, segredos 2FA, códigos) | Qualquer escrita. Para análise e suporte |

Os `GRANT`s ficam numa migration SQL. O teste de integração 5.13 verifica que `app_runtime` não consegue apagar o `audit_log`.

## 3.8 Migrations

- `drizzle-kit generate` gera o SQL e **eu reviso** cada migration (o SQL vai no resumo da entrega, antes do push). Constraints, extensions e grants em SQL manual.
- **Nunca editar** migration já aplicada; correções são migrations novas.
- **Expand/contract** (compatível com a versão anterior do app), porque deploy e migration não são atômicos:
  1. adicionar coluna nullable ou tabela nova;
  2. deploy do código que escreve nas duas;
  3. backfill;
  4. deploy que lê só o novo;
  5. remover o antigo numa migration posterior.
- O CI aplica todas as migrations num banco vazio a cada push.
- Em produção, as migrations rodam no build da Netlify com `app_migrator` (ver `10-operacao.md` 10.4).

## 3.9 Seeds

| Seed | Onde roda | Conteúdo |
|---|---|---|
| `base` | Todos os ambientes (idempotente, upsert) | `settings` padrão, serviço, regras de preço padrão e dezembro, barbeiro principal (André). Sem agenda: ele abre a primeira semana pelo painel |
| `dev` | Só local, nuvem e preview | ~30 clientes falsos (`@faker-js/faker` em pt-BR, e-mails `@example.com`), agenda aberta nas próximas 2 semanas, períodos de plano (pagos, aguardando e em atraso), atendimentos passados e futuros (pagos e pendentes), uma exceção de calendário |
| Admins (André e desenvolvedor) | Nunca por seed | Só por `pnpm admin:create` (pede o e-mail no terminal e envia o convite para cadastrar passkey/TOTP) |
| Barbeiro funcionário | Nunca por seed | Convite pelo painel (admin, com step-up) |

## 3.10 Retenção e limpeza (job diário)

| Dado | Retenção |
|---|---|
| `idempotency_keys` | Apagar depois de `expires_at` |
| `email_outbox` `SENT` | 30 dias; `DEAD` 90 dias |
| `verification` (códigos) | Apagar quando expirado |
| `session` | Apagar quando expirada |
| Clientes sem agendamento há 12 meses (`retention_months`) | Anonimizar |
| `audit_log` | 5 anos |
| Atendimentos | Mantidos (relatório financeiro); anonimizados junto com o cliente |

**Anonimizar** = trocar nome por "Cliente removido", e-mail por `removido+<uuid>@invalid`, telefone por NULL, status `ANONYMIZED`, apagar sessões, contas e passkeys. Os atendimentos continuam apontando para o mesmo id.
