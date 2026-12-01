# ADR-002: Monólito modular

- **Status:** aceita (dez/2026)
- **Especificação:** docs/especificacao/02-arquitetura.md (2.5)

## Contexto
Uma pessoa mantém o sistema; o domínio é pequeno (preço, plano, agenda, calendário, notificações).

## Decisão
Um app Next.js dividido em módulos (pricing, subscriptions, scheduling, calendar, ...), cada um com domain/ (puro), application/ e infra/, e API pública em index.ts. Fronteiras verificadas por lint (no-restricted-imports): domain não importa application, infra, banco, next nem react; app/ e components/ só usam o index.ts do módulo; entre módulos só pelo index.ts. Dentro de um módulo os imports são relativos.

## Alternativas descartadas
- Microserviços: complexidade operacional sem benefício neste tamanho.

## Consequências
Regras de negócio testáveis sem banco. A convenção de imports relativos dentro do módulo e alias entre módulos precisa ser mantida.
