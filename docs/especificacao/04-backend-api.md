# 04. Backend e API

**Leituras:** Server Components chamam a camada `application` diretamente (sem HTTP), sempre com a sessão.
**Escritas:** só por `POST/PATCH/PUT/DELETE /api/v1/...` (route handlers). O MVP **não usa Server Actions** (ADR-003).

## 4.1 Pipeline de toda rota: `withRoute()`

Todo route handler é declarado com um wrapper único, para nenhuma rota esquecer um passo:

```ts
export const POST = withRoute({
  auth: "client",                  // "public" | "client" | "barber" | "admin"
  stepUp: false,                   // exige reautenticação recente (admin)
  rateLimit: "booking",            // nome da política (05, 5.5)
  idempotent: true,                // exige Idempotency-Key
  body: CreateAppointmentSchema,   // Zod .strict()
  query: undefined,
}, async ({ session, body, ctx }) => {
  return createAppointment(ctx, { clientId: session.userId, ...body });
});
```

Ordem fixa dos passos:
1. Gera o `requestId` (UUID) e devolve no header `X-Request-Id`.
2. Em mutações, confere `Origin`/`Sec-Fetch-Site` (mesma origem); se falhar, 403 `CSRF_REJECTED`.
3. `Content-Type: application/json` obrigatório e corpo de no máximo 16 KB; se falhar, 415/413.
4. Carrega a sessão. Se a rota exige login e não há sessão, 401. Papel insuficiente, 403. Usuário `BLOCKED`, 403 `ACCOUNT_BLOCKED`. Perfil incompleto em rota de cliente, 403 `PROFILE_INCOMPLETE`.
5. Step-up, se exigido: login há mais de 10 min, 403 `STEP_UP_REQUIRED`.
6. Rate limit da política. Estourou, 429 com `Retry-After`.
7. Valida query e body com Zod. Erro, 400 `VALIDATION_FAILED`, com os campos e mensagens em pt-BR.
8. Idempotência (4.4).
9. Executa o caso de uso, passando `ctx = { clock, db, logger, requestId, actor }`.
10. Mapeia `DomainError` para Problem Details (4.3). Erro inesperado vira 500 genérico, enviado ao Sentry com `requestId`.
11. Log de acesso: método, rota (template, sem ids), status, latência, `requestId`, `userId`. **Nunca** e-mail, telefone, corpo ou cookies.
12. Headers: `Cache-Control: no-store` em toda resposta autenticada.

## 4.2 Contratos

Convenções:
- JSON em `camelCase`.
- Datas em ISO 8601 UTC (`2027-01-15T13:00:00Z`).
- Dinheiro em centavos (`priceCents`).
- Paginação por cursor (`?cursor=&limit=`, `limit` máximo 50).

**Recurso de outro usuário responde 404, nunca 403**, para não revelar que o recurso existe.

### Cliente
| Método e rota | Auth | Rate limit | Idempotente | Descrição |
|---|---|---|---|---|
| `GET /api/v1/availability?date=YYYY-MM-DD&barberId=` | client | `read` | — | Horários livres do dia, com a cotação para este cliente |
| `POST /api/v1/appointments` | client | `booking` | sim | Body `{ barberId, startsAt }`. 201 com o atendimento |
| `GET /api/v1/me/appointments?scope=upcoming\|past&cursor=` | client | `read` | — | Lista paginada |
| `POST /api/v1/appointments/{id}/cancel` | client (dono) | `booking` | sim | Cancela dentro do prazo |
| `GET /api/v1/appointments/{id}/calendar.ics` | client (dono) | `read` | — | Arquivo de calendário |
| `GET /api/v1/me` | client | `read` | — | Perfil, plano do mês atual e do próximo (status, créditos), quantos horários já tem em cada semana dos próximos 30 dias |
| `POST /api/v1/me/profile` | client | `profile` | — | Completa o cadastro: `{ name, phone, acceptTerms: true, marketingOptIn }` |
| `PATCH /api/v1/me` | client | `profile` | — | `{ name?, phone?, marketingOptIn? }` (e-mail não muda no MVP) |
| `GET /api/v1/me/export` | client | `sensitive` | — | JSON com todos os dados do titular |
| `POST /api/v1/me/delete` | client + código novo por e-mail | `sensitive` | sim | Anonimiza a conta. Recusa se houver agendamento em aberto |

Exemplo da resposta de disponibilidade:
```json
{
  "date": "2027-01-15",
  "timezone": "America/Sao_Paulo",
  "slots": [
    { "startsAt": "2027-01-15T12:00:00Z", "label": "09:00", "barberId": "…" }
  ],
  "quote": { "kind": "PLAN_CREDIT", "priceCents": 0, "reason": null, "creditsLeft": 3 }
}
```

### Admin e barbeiro
| Método e rota | Auth | Step-up | Descrição |
|---|---|---|---|
| `GET /api/v1/admin/agenda?from=&to=&barberId=` | barber | — | Atendimentos do intervalo (máx. 31 dias) |
| `POST /api/v1/admin/appointments` | barber | — | Encaixe: `{ clientId \| newClient{name, phone, email?}, barberId, startsAt, adminNote?, confirmOverLimit? }`. Idempotente. Ignora a antecedência mínima; passa dos limites semanal e diário só com `confirmOverLimit: true` (senão 409 `OVER_LIMIT_CONFIRMATION_REQUIRED`); nunca ignora sobreposição nem dia fechado |
| `POST /api/v1/admin/appointments/{id}/complete` | barber | — | `{ paid: boolean }` → COMPLETED; avulso fica PAID ou PENDING |
| `POST /api/v1/admin/appointments/{id}/mark-paid` | barber | — | Avulso PENDING → PAID ("Recebido") |
| `POST /api/v1/admin/appointments/{id}/correct` | barber | — | Corrige concluído ⇄ falta e pago ⇄ pendente, até 7 dias depois |
| `POST /api/v1/admin/appointments/{id}/no-show` | barber | — | → NO_SHOW |
| `POST /api/v1/admin/appointments/{id}/cancel` | barber | — | `{ reason }` obrigatório |
| `GET /api/v1/admin/clients?q=&cursor=` | barber | — | Busca por nome, e-mail ou telefone (mínimo 2 caracteres) |
| `GET /api/v1/admin/clients/{id}` | barber | — | Ficha: dados, planos, histórico, no-shows |
| `POST /api/v1/admin/clients/{id}/subscriptions` | admin | — | `{ month }` ativa o período (`AWAITING_PAYMENT`) e dispara a conversão automática para crédito (01, 1.3) |
| `POST /api/v1/admin/subscriptions/{id}/mark-paid` | admin | — | → `PAID`; se estava em atraso, reconverte os futuros para crédito |
| `POST /api/v1/admin/subscriptions/{id}/cancel` | admin | sim | Cancela o período (só sem créditos usados) |
| `POST /api/v1/admin/clients/{id}/block` e `/unblock` | admin | sim | `{ reason }` |
| `GET/PUT /api/v1/admin/settings` | admin | PUT: sim | Configurações |
| `GET /api/v1/admin/schedule?barberId=&week=YYYY-Www` | barber | — | Períodos abertos da semana, com dias fechados e avisos de calendário |
| `PUT /api/v1/admin/schedule?barberId=&week=YYYY-Www` | barber (a própria) / admin | — | Substitui os períodos da semana inteira. Recusa dia fechado (`DAY_CLOSED`) e remoção que deixe atendimento confirmado fora (`SCHEDULE_CONFLICT`, com a lista) |
| `POST /api/v1/admin/schedule/copy-previous-week` | barber (a própria) / admin | — | `{ barberId, week }` devolve a **prévia** copiada (pulando dias fechados) para ajustar e salvar com o PUT |
| `GET/POST/DELETE /api/v1/admin/time-off` | barber (a própria) / admin | — | Bloqueio parcial dentro de um dia aberto. Recusa se houver atendimento confirmado no período (`SCHEDULE_CONFLICT`) |
| `GET /api/v1/admin/calendar?year=` | barber | — | Feriados calculados do ano, avisos, lembretes e exceções |
| `POST/DELETE /api/v1/admin/calendar/overrides` | admin | — | `{ date, kind: CLOSE_DAY \| OPEN_HOLIDAY, reason }`. `CLOSE_DAY` recusa com atendimentos confirmados no dia |
| `GET /api/v1/admin/barbers` | admin | — | Equipe |
| `POST /api/v1/admin/barbers/invite` | admin | sim | `{ name, email }` cria o barbeiro e envia o convite (passkey/TOTP obrigatórios no primeiro acesso) |
| `POST /api/v1/admin/barbers/{id}/deactivate` | admin | sim | Recusa com atendimentos futuros |
| `GET/POST/PATCH /api/v1/admin/price-rules` | admin | escrita: sim | Sem DELETE: desativar com `active: false` |
| `GET /api/v1/admin/reports/monthly?month=YYYY-MM` | admin | — | Ver 4.6 |
| `GET /api/v1/admin/audit-log?entity=&cursor=` | admin | — | Somente leitura |

### Infra
| Rota | Descrição |
|---|---|
| `GET /api/health` | `{ status, db: "ok" }` com `SELECT 1` e timeout de 2s. Sem versão, sem dados internos |
| `/api/auth/*` | Better Auth |

## 4.3 Erros (RFC 9457)

`Content-Type: application/problem+json`:
```json
{
  "type": "/problems/slot-taken",
  "title": "Horário indisponível",
  "status": 409,
  "code": "SLOT_TAKEN",
  "detail": "Esse horário acabou de ser reservado. Escolha outro.",
  "requestId": "…"
}
```

Catálogo de códigos (único lugar onde os textos ficam; a interface usa o `code` para decidir o que fazer):

| Código | HTTP | Mensagem ao usuário |
|---|---|---|
| `VALIDATION_FAILED` | 400 | Por campo, em pt-BR |
| `PAYLOAD_TOO_LARGE` | 413 | "O pedido é grande demais." (corpo acima de 16 KB) |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | "Formato de pedido não aceito." (corpo que não é JSON) |
| `UNAUTHENTICATED` | 401 | "Sua sessão expirou. Entre de novo." |
| `FORBIDDEN` | 403 | "Você não tem acesso a isso." |
| `CSRF_REJECTED` | 403 | "Não foi possível confirmar a origem do pedido. Recarregue a página." |
| `ACCOUNT_BLOCKED` | 403 | "Sua conta está bloqueada. Fale com a barbearia." |
| `PROFILE_INCOMPLETE` | 403 | Redireciona para o cadastro |
| `STEP_UP_REQUIRED` | 403 | Abre a reautenticação |
| `ENROLLMENT_REQUIRED` | 403 | "Conclua a configuração de segurança da sua conta para continuar." (funcionário sem senha trocada, TOTP e passkey) |
| `NOT_FOUND` | 404 | "Não encontramos isso." |
| `SLOT_TAKEN` | 409 | "Esse horário acabou de ser reservado. Escolha outro." |
| `IDEMPOTENCY_KEY_REUSED` | 422 | Erro de programação (logar como erro) |
| `SLOT_UNAVAILABLE` | 422 | "Esse horário não está mais disponível." |
| `OUTSIDE_BOOKING_WINDOW` | 422 | "Dá para agendar de {min} até {max} dias à frente." |
| `MAX_BOOKINGS_PER_WEEK` | 422 | "Você já tem {n} horários nesta semana. Escolha um dia da semana que vem." |
| `DAY_CLOSED` | 422 | "Esse dia está fechado ({motivo})." |
| `OVER_LIMIT_CONFIRMATION_REQUIRED` | 409 | Só admin: a tela pede confirmação |
| `SCHEDULE_CONFLICT` | 422 | Lista dos atendimentos em conflito |
| `MAX_BOOKINGS_PER_DAY` | 422 | "Você já tem um horário nesse dia." |
| `CANCEL_DEADLINE_PASSED` | 422 | "O prazo para cancelar pelo app era {prazo}. Fale com a barbearia pelo WhatsApp." |
| `PLAN_NOT_ALLOWED_IN_PERIOD` | 422 | "O plano mensalista não vale em {mês}." |
| `RATE_LIMITED` | 429 | "Muitas tentativas. Tente de novo em {tempo}." |
| `INTERNAL` | 500 | "Algo deu errado do nosso lado. Tente de novo em instantes." |
| `SERVICE_UNAVAILABLE` | 503 | "Serviço temporariamente indisponível. Tente de novo em instantes." (limitador fora do ar nas rotas de login) |

## 4.4 Idempotência

Obrigatória em todo endpoint marcado como idempotente. Header `Idempotency-Key` com UUID v4/v7, **gerado pelo cliente uma vez por intenção** (por exemplo, ao abrir a tela de confirmação) e reaproveitado em todas as tentativas daquela intenção.

Fluxo, **dentro da mesma transação** da escrita:
1. Sem header ou UUID inválido: 400 `VALIDATION_FAILED`.
2. `request_hash` = SHA-256 do `método + rota + corpo JSON canônico` (chaves ordenadas).
3. `SELECT` em `idempotency_keys` por `(user_id, key)`:
   - existe com o mesmo hash: devolve `response_status` e `response_body` salvos, com o header `Idempotent-Replayed: true`, sem executar nada;
   - existe com hash diferente: 422 `IDEMPOTENCY_KEY_REUSED`.
4. Executa o caso de uso e faz `INSERT` da chave com a resposta, na mesma transação. Se uma requisição concorrente com a mesma chave chegar ao mesmo tempo, o `INSERT` dela espera a primeira terminar o commit, falha por chave duplicada, e ela repete o passo 3 (replay).
5. Só respostas de sucesso (2xx) são guardadas. Um erro de negócio (ex.: `SLOT_TAKEN`) não grava a chave; repetir dá o mesmo erro.

## 4.5 Casos de uso (camada `application`)

Cada um é uma função `(ctx, input) => Promise<Result>` que recebe `clock`, abre a transação, chama o domínio e enfileira efeitos (outbox, auditoria) **na mesma transação**.

| Caso de uso | Efeitos na transação |
|---|---|
| `createAppointment` | Crédito (se plano), atendimento, chave de idempotência, outbox `booking_confirmed` |
| `cancelAppointment` | Status, devolução de crédito, outbox `booking_cancelled` (cliente) e, se foi o cliente, `booking_cancelled_barber` (barbeiro), auditoria (se admin) |
| `completeAppointment` / `markNoShow` / `markAppointmentPaid` / `correctAppointment` | Status, `payment_status`, auditoria |
| `rescheduleAppointment` (admin) | Cancela + cria, outbox `booking_rescheduled`, auditoria |
| `activateSubscriptionPeriod` / `markSubscriptionPaid` / `cancelSubscriptionPeriod` | Período, conversão automática para crédito (01, 1.3), auditoria, outbox `plan_activated` |
| `expireOverduePlans` (job) | Converte créditos futuros em avulso, devolve créditos, auditoria |
| `saveWeekSchedule` / `copyPreviousWeek` | Blocos da semana, auditoria |
| `setCalendarOverride` / `removeCalendarOverride` | Exceção, auditoria |
| `inviteBarber` / `deactivateBarber` | Usuário `BARBER`, barbeiro, outbox `barber_invite`, auditoria |
| `updateSettings` / `createTimeOff` / `upsertPriceRule` | Dados, auditoria com antes e depois |
| `blockClient` / `unblockClient` | Status, revoga as sessões, auditoria |
| `completeProfile` / `updateProfile` | Perfil |
| `exportMyData` | Somente leitura; auditoria `data.exported` |
| `anonymizeClient` | Anonimização (3.10), auditoria |

## 4.6 Relatório mensal

`GET /api/v1/admin/reports/monthly?month=2027-01` devolve:
- atendimentos por status (concluídos, no-show, cancelados);
- receita estimada avulsa (soma de `price_cents` dos `COMPLETED` `SINGLE`);
- avulsos recebidos (`PAID`) e **a receber** (`PENDING`), com a lista de quem deve;
- mensalidades pagas (soma de `price_cents` dos períodos `PAID` do mês) e aguardando pagamento;
- mensalistas ativos;
- créditos usados e não usados;
- taxa de no-show;
- ocupação (horários ocupados / horários ofertados).

Calculado com consultas SQL agregadas, sem tabelas pré-calculadas no MVP.

## 4.7 Jobs agendados (Netlify Scheduled Functions)

Cada função em `netlify/functions/` só chama um caso de uso. Sem parâmetros de entrada; idempotente; termina em menos de 30s (processa em lotes). A Netlify roda o cron em **UTC**.

| Job | Cron (UTC) | O que faz |
|---|---|---|
| `outbox-dispatch` | `* * * * *` | Envia até 20 e-mails pendentes (`FOR UPDATE SKIP LOCKED`), ver `08-notificacoes.md` |
| `reminders` | `*/15 * * * *` | Enfileira lembretes de atendimentos `CONFIRMED` que começam entre `now + 24h - 15min` e `now + 24h` (`dedupe_key` evita duplicata) |
| `daily-summary` | `0 10 * * *` (07h locais) | Enfileira o resumo do dia para o admin |
| `close-day` | `59 2 * * *` (23h59 locais) | Marca como `COMPLETED` os `CONFIRMED` do dia que já terminaram; avulsos ficam `PAID` |
| `plan-overdue` | `5 3 * * *` (00h05 locais) | No dia seguinte a `plan_payment_due_day`, roda `expireOverduePlans` |
| `housekeeping` | `0 6 * * *` (03h locais) | Limpeza e retenção (3.10) |

Cada execução registra no log o início, o fim, quantos itens processou e quantos falharam. Uma falha manda alerta pelo Sentry.
