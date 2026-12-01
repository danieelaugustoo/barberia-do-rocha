# 01. Regras de negócio

Todas as regras deste arquivo moram na **camada de domínio** (funções puras, sem I/O, com `now` recebido como parâmetro) e têm **100% de cobertura de testes**. Valores marcados como *configurável* vêm da tabela `settings` ou `price_rules` (ver `03-banco-de-dados.md`), nunca de constantes espalhadas no código.

## 1.1 Glossário

| Termo | Significado |
|---|---|
| **Atendimento** | Um horário reservado para o serviço corte + barba + sobrancelha (50 min) |
| **Avulso** | Cliente, ou atendimento, pago por unidade, direto ao barbeiro |
| **Mensalista** | Cliente com plano no mês do atendimento |
| **Período do plano** | Um mês do calendário (fuso `America/Sao_Paulo`) em que o cliente tem plano. Ex.: `2027-01` |
| **Crédito** | Direito a 1 atendimento dentro de um período do plano. Padrão: 4 por período |
| **Data local** | Data e hora convertidas para `America/Sao_Paulo`. **Toda regra de calendário usa a data local do início do atendimento** |
| **Semana** | De segunda a domingo, pela data local |
| **Agenda da semana** | Os períodos de trabalho que o barbeiro abre em cada dia (ex.: terça 9h–12h e 14h–19h). Sem período aberto, o dia não tem horário |
| **Regra de preço** | Linha da tabela `price_rules` que define preço e se o plano vale num intervalo de datas |
| **Dia fechado** | Domingo, feriado que bloqueia ou dia bloqueado manualmente pelo barbeiro |

## 1.2 Preço

### Regras de preço vigentes (seed inicial)

| Regra | Vigência | Preço avulso | Plano vale? | Prioridade |
|---|---|---|---|---|
| Padrão | sempre | R$ 25,00 (`2500`) | sim | 0 |
| Dezembro | todo mês 12 (recorrente) | R$ 35,00 (`3500`) | **não** | 10 |

Configurações do plano (`settings`): preço `8500`, créditos por período `4`. O André pode mudar todos esses valores no painel (para mais ou para menos), sem afetar atendimentos já marcados.

### Como o preço é resolvido
Função de domínio `quote(input) → Quote`:

```
input:
  startsAtUtc          // início do atendimento
  priceRules[]         // regras ativas
  subscriptionPeriod?  // período do plano do cliente no MÊS LOCAL do atendimento (ou null)
  settings, now

passos:
  1. localDate = toLocal(startsAtUtc, "America/Sao_Paulo").date
  2. regras candidatas = regras ativas que cobrem localDate
     (intervalo starts_on..ends_on inclusivo, ou recurring_month == mês de localDate, ou regra padrão)
  3. regra = candidata de MAIOR prioridade; empate → a de id mais recente; nenhuma → erro de configuração (500, alerta)
  4. se regra.plan_allowed
       e creditsUsable(subscriptionPeriod, localDate, now)        // ver 1.3
       e subscriptionPeriod.credits_used < credits_total
     → { kind: PLAN_CREDIT, priceCents: 0, priceRuleId, subscriptionPeriodId }
  5. senão → { kind: SINGLE, priceCents: regra.price_cents, priceRuleId, reason }
     reason ∈ { NO_PLAN, PLAN_NOT_ALLOWED_IN_PERIOD, PLAN_OVERDUE, NO_CREDITS_LEFT }
```

O `reason` existe para a interface explicar o preço ao cliente (ver textos em `07-ui-ux.md`). Em mês cuja regra não permite plano (dezembro) o motivo é sempre `PLAN_NOT_ALLOWED_IN_PERIOD`, **mesmo sem período**: ninguém tem período nesse mês, então `NO_PLAN` ali diria ao cliente que o plano "ainda será ativado", o que é falso.

### Invariantes
- O preço é calculado **no servidor** no momento da criação e **gravado no atendimento** (snapshot: `price_cents`, `price_rule_id`, `payment_kind`). Mudar uma regra depois **não altera** atendimentos já criados. As únicas mudanças de tipo de pagamento depois de criado são as conversões automáticas de 1.3, sempre registradas na auditoria.
- **Vale a data do atendimento, não a data em que foi agendado.**
- Dinheiro sempre em centavos (inteiro). Formatação só na borda (`Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`).
- Regras de preço não se apagam: são desativadas (`active = false`), porque atendimentos antigos apontam para elas.

## 1.3 Plano mensalista

- Quem cria o período é o **admin**: na ficha do cliente, escolhe o mês e clica em "Ativar". O cliente não se autopromove.
- O mensalista **paga no começo do mês**, por fora, direto ao André. O sistema **só registra** se foi pago; não cobra ninguém.
- Estados do período:

| Status | Quando | Créditos valem? |
|---|---|---|
| `AWAITING_PAYMENT` | Logo depois de ativado | Sim, para atendimentos **até o dia `plan_payment_due_day` (10) do mês**, inclusive |
| `PAID` | O admin marcou "Pago" | Sim, o mês inteiro |
| `CANCELLED` | O admin cancelou (só sem créditos usados) | Não |

- `creditsUsable(period, localDate, now)` é verdadeiro se `period.status == PAID`, ou se `period.status == AWAITING_PAYMENT` e o dia de `localDate` ≤ 10.
- **Plano em atraso** (`AWAITING_PAYMENT` depois do dia 10):
  - o job `plan-overdue` (00h05 do dia 11) converte os atendimentos futuros com crédito daquele mês em **avulso** (preço da regra vigente, `reason = PLAN_OVERDUE`) e devolve os créditos;
  - novos agendamentos daquele mês saem como avulso;
  - o cliente aparece em destaque no painel ("Plano de janeiro sem pagamento");
  - quando o admin marca "Pago", os atendimentos futuros avulsos do mês voltam a ser crédito automaticamente (ver "Conversão automática").
- **Dezembro:** o admin não consegue ativar período em mês cuja regra de preço tem `plan_allowed = false`. A tela explica o motivo. Em dezembro, todo mundo paga avulso.
- Créditos **não acumulam** entre meses.
- **Consomem crédito:** atendimentos `CONFIRMED`, `COMPLETED` e `NO_SHOW` (falta sem avisar consome).
- **Devolvem crédito:** cancelamento pelo cliente dentro do prazo, qualquer cancelamento pelo admin e a conversão por atraso.
- **5º atendimento no mês:** permitido, como avulso, com preço da regra vigente (o plano continua devido).
- **Conversão automática para crédito.** Quando um período passa a permitir crédito (ativado, ou marcado como pago depois de atrasar), o sistema percorre os atendimentos **futuros**, `CONFIRMED` e `SINGLE` daquele cliente naquele mês, em ordem de data, e converte cada um em `PLAN_CREDIT` enquanto houver crédito. Cobre o caso do mensalista que marcou o mês seguinte antes de o André ativá-lo. Na tela de confirmação o cliente vê: "Por enquanto avulso. Vira crédito quando o plano de fevereiro for ativado."
- O consumo de crédito é **atômico no banco** (ver 3.4): duas requisições simultâneas nunca usam o mesmo último crédito.

## 1.4 Agenda da semana (montada pelo barbeiro)

- O barbeiro **abre a semana**: para cada dia, define um ou mais períodos (ex.: 9h–12h e 14h–19h). Mais de um período no mesmo dia representa o almoço ou uma pausa.
- **"Copiar semana anterior"** copia os períodos da semana anterior para a semana escolhida, pulando os dias fechados, e deixa o barbeiro ajustar antes de salvar.
- Não existe grade fixa que se repete sozinha: **dia sem período aberto não tem horário.**
- Dias fechados (1.9) não aceitam período. Se o barbeiro tentar abrir um feriado, o sistema avisa e oferece "Trabalhar neste feriado", que cria a exceção.
- Remover ou encolher um período que tenha atendimento confirmado é recusado, com a lista dos atendimentos em conflito. Eles precisam ser cancelados ou remarcados antes.

## 1.5 Disponibilidade

Função de domínio `availableSlots(date, barber, context, now) → Slot[]`.

| Parâmetro (`settings`) | Padrão | Significado |
|---|---|---|
| `service_duration_minutes` | 50 | Duração do atendimento |
| `slot_step_minutes` | 50 | Intervalo entre inícios possíveis (igual à duração) |
| `min_lead_minutes` | 120 | Antecedência mínima para o cliente agendar |
| `max_advance_days` | 30 | Até quantos dias à frente |
| `max_bookings_per_week` | 2 | Máximo de atendimentos por cliente por semana (seg–dom) |
| `max_bookings_per_day_per_client` | 1 | Máximo por cliente no mesmo dia local |

Algoritmo, para uma data local D e um barbeiro:
1. Se D < hoje local, D > hoje + `max_advance_days` ou D é dia fechado → nenhum horário.
2. Pegue os períodos abertos pelo barbeiro para D (`schedule_blocks`).
3. Em cada período, gere inícios a partir do começo do período, de `slot_step_minutes` em `slot_step_minutes`, enquanto `início + duração ≤ fim do período`.
4. Remova horários que se sobreponham a `time_off` (bloqueio parcial) ou a atendimentos não cancelados.
5. Remova horários com início `< now + min_lead_minutes`.
6. Devolva os horários em UTC (ISO 8601) mais um rótulo local `HH:mm` gerado na borda.

Bordas que os testes cobrem: virada de dia, período que não comporta um atendimento inteiro no fim (ex.: 9h–12h com 50 min → 9:00, 9:50, 10:40; 11:30 não cabe), bloqueio parcial no meio do dia, `now` exatamente no limite da antecedência, feriado móvel, fuso (o Brasil não tem horário de verão hoje, mas use a base de fusos (tz database), nunca offset fixo `-03:00`).

## 1.6 Criar agendamento (cliente)

Validações, na ordem (cada falha tem código de erro próprio, ver `04-backend-api.md`):
1. Cliente autenticado, perfil completo e status `ACTIVE` (não bloqueado).
2. O horário pertence a `availableSlots` **agora** (recalculado no servidor; nunca confiar no que o navegador mostrou).
3. Atendimentos do cliente na mesma semana (seg–dom, status `CONFIRMED`, `COMPLETED` ou `NO_SHOW`) < `max_bookings_per_week`. Vale para **todo cliente**, avulso ou mensalista; a semana que cruza dois meses soma tudo; o 3º é **bloqueado** (`MAX_BOOKINGS_PER_WEEK`).
4. Atendimentos do cliente no mesmo dia local < `max_bookings_per_day_per_client`.
5. `quote()` define o preço e o tipo (plano ou avulso).
6. Na mesma transação: consome o crédito (se plano), insere o atendimento (a exclusion constraint garante que não há sobreposição), grava a chave de idempotência e enfileira os e-mails no outbox.

**Encaixe pelo barbeiro/admin:** ignora a antecedência mínima e pode passar do limite semanal ou diário, mas só depois de um aviso explícito na tela ("Este cliente já tem 2 horários nesta semana. Marcar mesmo assim?"). Nunca ignora a sobreposição nem os dias fechados.

## 1.7 Cancelar

### Prazo do cliente
Função de domínio `cancelDeadline(startsAtUtc) → instante`:

```
prazo = início − cancel_hours_before (5h)
se a hora local de prazo < cancel_earliest_time (08:00):
    prazo = dia anterior ao do atendimento, às cancel_previous_day_time (22:00) locais
```

| Atendimento | Prazo para cancelar pelo app |
|---|---|
| Ter 09:00 | Seg 22:00 |
| Ter 12:00 (5h antes = 07:00) | Seg 22:00 |
| Ter 12:50 (5h antes = 07:50) | Seg 22:00 |
| Ter 13:00 (5h antes = 08:00) | Ter 08:00 |
| Ter 16:20 | Ter 11:20 |

Os três valores são configuráveis. A tela de confirmação e o e-mail mostram o prazo calculado ("Você pode cancelar pelo app até segunda, 22:00").

### Quem cancela

| Quem | Quando | Resultado |
|---|---|---|
| Cliente | Até o prazo | `CANCELLED`; devolve crédito se `PLAN_CREDIT`; o horário reabre na hora para outros clientes; e-mail ao cliente; **e-mail imediato ao barbeiro** |
| Cliente | Depois do prazo | Recusado (`CANCEL_DEADLINE_PASSED`); a tela sugere falar no WhatsApp |
| Barbeiro/admin | A qualquer momento antes do início | `CANCELLED` com motivo obrigatório; devolve crédito; e-mail ao cliente |
| Barbeiro/admin | Depois do início | Não cancela: marca concluído ou falta |

**Remarcar = cancelar + criar outro**, com preço recalculado. Para o cliente, "Remarcar" escolhe o novo horário primeiro e só cancela o antigo depois que o novo é confirmado, tudo dentro do prazo e dos limites. Para o admin, a tela mostra o preço novo antes de confirmar.

## 1.8 Ciclo de vida e pagamento do atendimento

```
CONFIRMED ──cancelar──▶ CANCELLED
    │
    ├──"Concluído"────────────▶ COMPLETED + PAID      (avulso)  / COMPLETED (plano)
    ├──"Concluído, não pagou"─▶ COMPLETED + PENDING   (só avulso)
    ├──job close-day 23h59────▶ COMPLETED + PAID      (avulso)  / COMPLETED (plano)
    └──"Não veio"─────────────▶ NO_SHOW
COMPLETED ⇄ NO_SHOW e PAID ⇄ PENDING   (só admin/barbeiro, até 7 dias depois, com auditoria)
```

- `payment_status` do atendimento: `NOT_APPLICABLE` (plano, falta ou cancelado), `PENDING` ou `PAID`.
- Avulso pendente aparece na ficha do cliente e no relatório ("A receber"). O barbeiro marca "Recebido" quando o cliente pagar.
- `CANCELLED` é final. O status nunca volta para `CONFIRMED`.
- **Concluir e marcar falta só valem a partir do início do atendimento**; cancelar (admin) só **antes** do início. Um toque errado num horário futuro consumiria crédito, contaria para o alerta de faltas e manteria o horário ocupado.
- **Faltas:**
  - consomem o crédito do mensalista;
  - do avulso, só ficam registradas;
  - a partir de `noshow_alert_threshold` (2) faltas em `noshow_alert_window_days` (90), a ficha e a agenda mostram o alerta;
  - bloquear é decisão do admin; nada automático.

## 1.9 Calendário: domingos, feriados e datas especiais

O sistema guarda **regras**, não listas de datas, e calcula cada ano sozinho (módulo `calendar`, função pura `holidaysForYear(year)`). Localidade: **São Paulo capital**.

| Regra | Tipo de cálculo | Efeito |
|---|---|---|
| Domingo (`closed_weekdays = {0}`) | Dia da semana | **Fecha** |
| 01/01 Confraternização Universal | Data fixa (nacional) | **Fecha** |
| 25/01 Aniversário de São Paulo | Data fixa (municipal) | **Fecha** |
| Sexta-feira Santa | Páscoa − 2 dias (nacional) | **Fecha** |
| 21/04 Tiradentes | Data fixa (nacional) | **Fecha** |
| 01/05 Dia do Trabalho | Data fixa (nacional) | **Fecha** |
| Corpus Christi | Páscoa + 60 dias (municipal) | **Fecha** |
| 09/07 Revolução Constitucionalista | Data fixa (estadual) | **Fecha** |
| 07/09 Independência | Data fixa (nacional) | **Fecha** |
| 12/10 Nossa Senhora Aparecida | Data fixa (nacional) | **Fecha** |
| 02/11 Finados | Data fixa (nacional) | **Fecha** |
| 15/11 Proclamação da República | Data fixa (nacional) | **Fecha** |
| 20/11 Consciência Negra | Data fixa (nacional desde 2024) | **Fecha** |
| 25/12 Natal | Data fixa (nacional) | **Fecha** |
| Carnaval (segunda e terça) | Páscoa − 48 e − 47 | **Aviso** (ponto facultativo) |
| Quarta-feira de Cinzas | Páscoa − 46 | **Aviso** |
| 24/12 e 31/12 | Data fixa | **Aviso** |
| Dia das Mães | 2º domingo de maio | **Lembrete** na semana anterior ("Sábado deve lotar") |
| Dia dos Pais | 2º domingo de agosto | **Lembrete** na semana anterior |

- A **Páscoa** é calculada pelo algoritmo de Meeus/Jones/Butcher (calendário gregoriano). Teste de referência: Páscoa em 28/03/2027, 16/04/2028 e 01/04/2029.
- Um feriado no domingo **não muda de dia** (no Brasil não há transferência automática).
- **Exceções do barbeiro** (tabela `calendar_overrides`):
  - "Fechar este dia": qualquer data, para o que a regra não pegar (lei nova, ponto facultativo decretado, imprevisto);
  - "Trabalhar neste feriado": reabre um feriado específico daquele ano.
- **Revisão anual:** em dezembro, o painel mostra a faixa "Feriados de {ano seguinte} calculados, confira", com a lista completa e as ações de exceção.
- Lei nova que crie, mude ou extinga feriado: atualizar a regra no código, com teste. Até lá, a exceção manual cobre.

## 1.10 Tabela de casos (vira teste de domínio, um por linha)

| # | Cenário | Esperado |
|---|---|---|
| 1 | Avulso, atendimento 16/11 | SINGLE, 2500 |
| 2 | Avulso, atendimento 15/12 | SINGLE, 3500 |
| 3 | Mensalista PAID, 1º crédito, 10/11 | PLAN_CREDIT, 0 |
| 4 | Mensalista PAID com 4 créditos usados, 24/11 | SINGLE, 2500, `NO_CREDITS_LEFT` |
| 5 | Mensalista, atendimento 10/12 | SINGLE, 3500, `PLAN_NOT_ALLOWED_IN_PERIOD` |
| 6 | Agendado em 28/11 para 03/12 | SINGLE, 3500 (vale a data do atendimento) |
| 7 | Atendimento 31/12 às 23h locais (02h UTC de 01/01) | Regra de dezembro (data local), 3500 |
| 8 | Período AWAITING_PAYMENT, atendimento dia 08 | PLAN_CREDIT, 0 |
| 9 | Período AWAITING_PAYMENT, atendimento dia 10 | PLAN_CREDIT, 0 (dia 10 inclusive) |
| 10 | Período AWAITING_PAYMENT, atendimento dia 11 | SINGLE, 2500, `PLAN_OVERDUE` |
| 11 | Job do dia 11 com período ainda AWAITING_PAYMENT e 2 atendimentos futuros com crédito | Os 2 viram SINGLE; créditos devolvidos; auditoria |
| 12 | Admin marca PAID no dia 15 | Atendimentos futuros SINGLE do mês voltam a PLAN_CREDIT, até o limite de créditos |
| 13 | Mensalista marca 03/02 em 25/01, sem período de fevereiro | SINGLE, `NO_PLAN` |
| 14 | Admin ativa fevereiro depois do caso 13 | O atendimento de 03/02 vira PLAN_CREDIT, 0 |
| 15 | Admin tenta ativar plano em dezembro | Recusado, `PLAN_NOT_ALLOWED_IN_PERIOD` |
| 16 | 3º atendimento do cliente na mesma semana (avulso ou mensalista) | `MAX_BOOKINGS_PER_WEEK` |
| 17 | Semana de 31/01 a 06/02: 1 em janeiro e 1 em fevereiro, tenta o 3º | `MAX_BOOKINGS_PER_WEEK` (soma os meses) |
| 18 | Atendimento cancelado não conta no limite semanal | Permite o novo |
| 19 | Segundo atendimento no mesmo dia | `MAX_BOOKINGS_PER_DAY` |
| 20 | Cancelamento de atendimento às 16h20, feito às 11h | CANCELLED, crédito devolvido (prazo 11h20) |
| 21 | Cancelamento de atendimento às 12h, feito às 07h do mesmo dia | Recusado (prazo foi 22h da véspera) |
| 22 | Cancelamento de atendimento às 13h, feito às 08h do mesmo dia | Permitido (prazo exatamente 08h) |
| 23 | NO_SHOW de PLAN_CREDIT | Crédito continua consumido |
| 24 | NO_SHOW de avulso | Sem cobrança; conta para o alerta de faltas |
| 25 | "Concluído" de avulso | COMPLETED + PAID |
| 26 | Job close-day com avulso CONFIRMED já terminado | COMPLETED + PAID |
| 27 | Duas requisições simultâneas pelo último crédito | Uma PLAN_CREDIT, a outra SINGLE |
| 28 | Duas requisições simultâneas pelo mesmo horário | Uma criada, a outra `SLOT_TAKEN` |
| 29 | Admin desativa a regra de dezembro depois de agendamentos criados | Os agendamentos mantêm 3500 |
| 30 | Horário a 119 min de agora (mínimo 120) | Indisponível |
| 31 | Data a 31 dias (máximo 30) | Indisponível |
| 32 | Período 9h–12h com 50 min | Horários 9:00, 9:50 e 10:40 |
| 33 | Dia sem período aberto | Nenhum horário |
| 34 | Sexta-feira Santa de 2027 (26/03) com período aberto por engano | Nenhum horário (dia fechado) |
| 35 | Corpus Christi 2028 (15/06) com exceção "Trabalhar neste feriado" e período aberto | Horários disponíveis |
| 36 | Carnaval 2027 (09/02) | Horários normais; aviso no painel |
| 37 | Dia comum com exceção "Fechar este dia" | Nenhum horário |
| 38 | Encaixe do admin com o cliente já tendo 2 na semana | Permitido só com a confirmação do aviso |
| 39 | Regra de data específica com prioridade 20 sobre dezembro | Vale a de prioridade 20 |
