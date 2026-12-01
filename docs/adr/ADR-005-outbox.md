# ADR-005: Outbox no Postgres + Scheduled Function

- **Status:** aceita (dez/2026)
- **Especificação:** docs/especificacao/02-arquitetura.md (2.5)

## Contexto
E-mail não pode ser perdido nem duplicado, e falha de envio nunca desfaz o agendamento.

## Decisão
Registro em email_outbox na mesma transação do caso de uso; job a cada minuto envia com retry e backoff, usando o id do outbox como idempotency key do Resend (08, 8.3).

## Alternativas descartadas
- Fila externa (QStash, SQS): mais um serviço e mais um segredo.

## Consequências
Entrega com atraso de até 1 minuto (exceto código de login, enviado na hora). Cota do Resend controlada por prioridade.
