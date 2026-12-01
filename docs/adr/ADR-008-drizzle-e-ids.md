# ADR-008: Drizzle ORM e ids

- **Status:** aceita (dez/2026)
- **Especificação:** docs/especificacao/02-arquitetura.md (2.5)

## Contexto
É preciso SQL explícito e tipado, com constraints que o ORM não expressa (exclusion, grants), e ids não sequenciais.

## Decisão
Drizzle ORM + drizzle-kit, migrations em SQL revisáveis. Ids UUID v7. Para as tabelas do Better Auth (1.7.29), `advanced.database.generateId: "uuid"` é suportado: ids são uuid (v4, gerados pela biblioteca ou pelo banco) e as FKs para `user` são uuid (decisão D2). O schema dessas tabelas é gerado pela CLI (`db/better-auth.config.ts`) e ajustado à mão (timestamps com fuso, enums, `phone_e164`, CHECKs); ao regerar, reaplicar os ajustes.

## Alternativas descartadas
- Prisma: menos controle do SQL das constraints.
- Tabela de usuário própria fora do Better Auth: duplicaria a gestão de sessão.

## Consequências
Constraints críticas ficam em migrations SQL manuais.
