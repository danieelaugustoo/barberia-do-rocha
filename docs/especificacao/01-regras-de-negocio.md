# 01. Regras de negócio

Todas as regras deste arquivo moram na **camada de domínio** (funções puras, sem I/O, com `now` recebido como parâmetro) e têm **100% de cobertura de testes**. Valores marcados como *configurável* vêm da tabela `settings` ou `price_rules` (ver `03-banco-de-dados.md`), nunca de constantes espalhadas no código.

## 1.1 Glossário

| Termo | Significado |
|---|---|
| **Atendimento** | Um horário reservado para o serviço corte + barba + sobrancelha |
| **Avulso** | Cliente, ou atendimento, pago por unidade |
| **Mensalista** | Cliente com plano ativo no mês do atendimento |
| **Período do plano** | Um mês do calendário (fuso `America/Sao_Paulo`) em que o cliente tem plano. Ex.: `2027-01` |
| **Crédito** | Direito a 1 atendimento dentro de um período do plano. Padrão: 4 por período |
| **Data local** | Data e hora convertidas para `America/Sao_Paulo`. **Toda regra de calendário usa a data local do início do atendimento** |
| **Regra de preço** | Linha da tabela `price_rules` que define preço e se o plano vale num intervalo de datas |
| **Agendamento em aberto** | Atendimento com status `CONFIRMED` e início no futuro |

## 1.2 Preço

### Regras de preço vigentes (seed inicial)

| Regra | Vigência | Preço avulso | Plano vale? | Prioridade |
|---|---|---|---|---|
| Padrão | sempre | R$ 25,00 (`2500`) | sim | 0 |
| Dezembro | todo mês 12 (recorrente) | R$ 35,00 (`3500`) | **não** | 10 |

Configurações do plano (`settings`): preço `8500`, créditos por período `4`.

### Como o preço é resolvido
Função de domínio `quote(input) → Quote`:

```
input:
  startsAtUtc          // início do atendimento
  priceRules[]         // regras ativas
  subscriptionPeriod?  // período do plano do cliente no MÊS LOCAL do atendimento (ou null)
  settings

passos:
  1. localDate = toLocal(startsAtUtc, "America/Sao_Paulo").date
  2. regras candidatas = regras ativas que cobrem localDate
     (intervalo starts_on..ends_on inclusivo, ou recurring_month == mês de localDate, ou regra padrão)
  3. regra = candidata de MAIOR prioridade; empate → a de id mais recente; nenhuma → erro de configuração (500, alerta)
  4. se regra.plan_allowed
       e subscriptionPeriod.status == ACTIVE
       e subscriptionPeriod.credits_used < credits_total
     → { kind: PLAN_CREDIT, priceCents: 0, priceRuleId, subscriptionPeriodId }
  5. senão → { kind: SINGLE, priceCents: regra.price_cents, priceRuleId, reason }
     reason ∈ { NO_PLAN, PLAN_NOT_ALLOWED_IN_PERIOD, PLAN_NOT_PAID, NO_CREDITS_LEFT }
```

O `reason` existe para a interface explicar o preço ao cliente (ver textos em `07-ui-ux.md`).

### Invariantes
- O preço é calculado **no servidor** no momento da criação e **gravado no atendimento** (snapshot: `price_cents`, `price_rule_id`, `payment_kind`). Mudar uma regra depois **não altera** atendimentos já criados.
- **Vale a data do atendimento, não a data em que foi agendado.**
- Dinheiro sempre em centavos (inteiro). Formatação só na borda (`Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`).
- Regras de preço não se apagam: são desativadas (`active = false`), porque atendimentos antigos apontam para elas.

## 1.3 Plano mensalista

- Quem cria o período é o **admin**: na ficha do cliente, escolhe o mês e marca como pago. O cliente não se autopromove.
- Estados do período: `PENDING_PAYMENT` → `ACTIVE` (pago) → *(fim do mês)*; ou `CANCELLED`.
- **Créditos só valem com o período `ACTIVE`** *(padrão da decisão em aberto 6)*.
- **Dezembro:** o admin não consegue criar período em mês cuja regra de preço tem `plan_allowed = false`. A tela explica o motivo.
- Créditos **não acumulam** entre meses.
- **Consomem crédito:** atendimentos `CONFIRMED`, `COMPLETED` e `NO_SHOW`.
- **Devolvem crédito:** cancelamento pelo cliente dentro do prazo, e qualquer cancelamento pelo admin.
- **5º atendimento no mês:** entra como avulso, com preço da regra vigente *(padrão da decisão 3)*.
- **Agendamento num mês sem período ativo:** entra como avulso. Quando o admin ativa aquele mês, a ficha do cliente lista os atendimentos avulsos futuros daquele mês com o botão "Usar crédito do plano", que converte para `PLAN_CREDIT` se houver crédito *(padrão da decisão 13)*.
- O consumo de crédito é **atômico no banco** (ver 3.4): duas requisições simultâneas nunca usam o mesmo último crédito.

## 1.4 Disponibilidade

Função de domínio `availableSlots(date, barber, context, now) → Slot[]`.

| Parâmetro (`settings`) | Padrão | Significado |
|---|---|---|
| `service_duration_minutes` | 40 | Duração do atendimento |
| `slot_step_minutes` | 40 | Intervalo entre inícios possíveis |
| `min_lead_minutes` | 60 | Antecedência mínima para agendar |
| `max_advance_days` | 30 | Até quantos dias à frente |
| `cancel_deadline_minutes` | 120 | Prazo para o cliente cancelar |
| `max_open_bookings` | 2 | Máximo de agendamentos em aberto por cliente (avulso e plano somados) |
| `max_bookings_per_day_per_client` | 1 | Máximo por cliente no mesmo dia local |

Algoritmo, para uma data local D e um barbeiro:
1. Se D < hoje local ou D > hoje + `max_advance_days` → nenhum horário.
2. Pegue os intervalos de `working_hours` do dia da semana de D. Mais de um intervalo no mesmo dia representa o almoço (ex.: 09:00–12:00 e 13:00–20:00).
3. Em cada intervalo, gere inícios a partir do começo do intervalo, de `slot_step_minutes` em `slot_step_minutes`, enquanto `início + duração ≤ fim do intervalo`.
4. Remova horários que se sobreponham a `time_off` (folga, feriado) ou a atendimentos não cancelados.
5. Remova horários com início `< now + min_lead_minutes`.
6. Devolva os horários em UTC (ISO 8601) mais um rótulo local `HH:mm` gerado na borda.

Bordas que os testes cobrem: virada de dia, intervalo que não comporta um atendimento inteiro no fim, folga parcial no meio do dia, `now` exatamente no limite da antecedência, fuso (o Brasil não tem horário de verão hoje, mas use a base de fusos (tz database), nunca offset fixo `-03:00`).

## 1.5 Criar agendamento (cliente)

Validações, na ordem (cada falha tem código de erro próprio, ver `04-backend-api.md`):
1. Cliente autenticado, perfil completo e status `ACTIVE` (não bloqueado).
2. O horário pertence a `availableSlots` **agora** (recalculado no servidor; nunca confiar no que o navegador mostrou).
3. Agendamentos em aberto do cliente < `max_open_bookings`.
4. Atendimentos do cliente no mesmo dia local < `max_bookings_per_day_per_client`.
5. `quote()` define o preço e o tipo (plano ou avulso).
6. Na mesma transação: consome o crédito (se plano), insere o atendimento (a exclusion constraint garante que não há sobreposição), grava a chave de idempotência e enfileira os e-mails no outbox.

## 1.6 Cancelar

| Quem | Quando | Resultado |
|---|---|---|
| Cliente | Até `cancel_deadline_minutes` antes do início | `CANCELLED`; devolve crédito se `PLAN_CREDIT`; e-mail ao cliente; entra no resumo diário |
| Cliente | Depois do prazo | Recusado (`CANCEL_DEADLINE_PASSED`); a tela sugere falar no WhatsApp |
| Admin | A qualquer momento antes do início | `CANCELLED` com motivo obrigatório; devolve crédito; e-mail ao cliente |
| Admin | Depois do início | Não cancela: marca `NO_SHOW` ou `COMPLETED` |

**Remarcar = cancelar + criar outro**, com preço recalculado (a tela do admin mostra o preço novo antes de confirmar). Para o cliente, "Remarcar" na interface faz as duas coisas em sequência, com o novo horário escolhido antes de cancelar o antigo.

## 1.7 Ciclo de vida do atendimento

```
CONFIRMED ──cancelar──▶ CANCELLED
    │
    ├──admin marca──▶ COMPLETED   (ou job automático às 23h59 locais, padrão da decisão 14)
    └──admin marca──▶ NO_SHOW
COMPLETED ⇄ NO_SHOW   (só admin, até 7 dias depois, com auditoria)
```

`CANCELLED` é final. O status nunca volta para `CONFIRMED`.

## 1.8 Tabela de casos (vira teste de domínio, um por linha)

| # | Cenário | Esperado |
|---|---|---|
| 1 | Avulso, atendimento 15/11 | SINGLE, 2500 |
| 2 | Avulso, atendimento 15/12 | SINGLE, 3500 |
| 3 | Mensalista ACTIVE, 1º crédito, 10/11 | PLAN_CREDIT, 0 |
| 4 | Mensalista ACTIVE com 4 créditos usados, 20/11 | SINGLE, 2500, `NO_CREDITS_LEFT` |
| 5 | Mensalista, atendimento 10/12 | SINGLE, 3500, `PLAN_NOT_ALLOWED_IN_PERIOD` |
| 6 | Agendado em 28/11 para 03/12 | SINGLE, 3500 (vale a data do atendimento) |
| 7 | Atendimento 31/12 às 23h20 locais (02h20 UTC de 01/01) | Regra de dezembro (data local), 3500 |
| 8 | Atendimento 01/01 às 00h00 locais | Regra padrão, 2500 |
| 9 | Período PENDING_PAYMENT | SINGLE, 2500, `PLAN_NOT_PAID` |
| 10 | Cancelamento de PLAN_CREDIT 3h antes (prazo 2h) | CANCELLED, crédito devolvido |
| 11 | Cancelamento de PLAN_CREDIT 1h antes | Recusado, crédito mantido |
| 12 | Cancelamento pelo admin 30 min antes | CANCELLED, crédito devolvido |
| 13 | NO_SHOW de PLAN_CREDIT | Crédito continua consumido |
| 14 | Duas requisições simultâneas pelo último crédito | Uma PLAN_CREDIT, a outra SINGLE |
| 15 | Duas requisições simultâneas pelo mesmo horário | Uma criada, a outra `SLOT_TAKEN` |
| 16 | Admin desativa a regra de dezembro depois de agendamentos criados | Os agendamentos mantêm 3500 |
| 17 | Horário a 59 min de agora (mínimo 60) | Indisponível |
| 18 | Data a 31 dias (máximo 30) | Indisponível |
| 19 | Terceiro agendamento em aberto (máximo 2) | `MAX_OPEN_BOOKINGS` |
| 20 | Segundo agendamento no mesmo dia | `MAX_BOOKINGS_PER_DAY` |
| 21 | Admin tenta criar período de plano em dezembro | Recusado, `PLAN_NOT_ALLOWED_IN_PERIOD` |
| 22 | Converter avulso futuro em crédito depois de ativar o mês | PLAN_CREDIT, 0, crédito consumido |
| 23 | Regra de data específica (ex.: feriado) com prioridade 20 sobre dezembro | Vale a de prioridade 20 |
