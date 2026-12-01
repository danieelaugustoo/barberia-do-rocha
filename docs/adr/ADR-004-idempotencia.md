# ADR-004: Idempotência por chave na mesma transação

- **Status:** aceita (dez/2026)
- **Especificação:** docs/especificacao/02-arquitetura.md (2.5)

## Contexto
Cliques repetidos e retentativas de rede não podem criar dois agendamentos.

## Decisão
Header Idempotency-Key (UUID) por intenção; a chave e a resposta são gravadas na mesma transação da escrita; só respostas 2xx são guardadas (04, 4.4).

## Alternativas descartadas
- Tabela com estado PROCESSING: mais estados e mais casos de borda.

## Consequências
Replay devolve a resposta original. Chaves expiram em 24h (housekeeping).
