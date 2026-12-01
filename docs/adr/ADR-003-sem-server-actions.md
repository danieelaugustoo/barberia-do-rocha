# ADR-003: MVP sem Server Actions

- **Status:** aceita (dez/2026)
- **Especificação:** docs/especificacao/02-arquitetura.md (2.5)

## Contexto
Server Actions são endpoints POST públicos implícitos. Toda escrita precisa de origem, autorização, rate limit, idempotência e auditoria uniformes.

## Decisão
Leituras em Server Components chamando application; escritas só por /api/v1 com withRoute().

## Alternativas descartadas
- Server Actions: mais difíceis de proteger de forma uniforme e de tornar idempotentes.

## Consequências
Um pipeline único protege toda escrita. Um pouco mais de código de cliente HTTP.
