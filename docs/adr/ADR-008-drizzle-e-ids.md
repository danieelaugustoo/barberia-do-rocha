# ADR-008: Drizzle ORM e ids

- **Status:** aceita (dez/2026)
- **Especificação:** docs/especificacao/02-arquitetura.md (2.5)

## Contexto
É preciso SQL explícito e tipado, com constraints que o ORM não expressa (exclusion, grants), e ids não sequenciais.

## Decisão
Drizzle ORM + drizzle-kit, migrations em SQL revisáveis. Ids UUID v7. Para as tabelas do Better Auth, usar geração de UUID se a versão instalada suportar; se não, user.id fica text e as FKs para user também (decisão D2; resultado registrado na Task 12 do plano).

## Alternativas descartadas
- Prisma: menos controle do SQL das constraints.
- Tabela de usuário própria fora do Better Auth: duplicaria a gestão de sessão.

## Consequências
Constraints críticas ficam em migrations SQL manuais.
