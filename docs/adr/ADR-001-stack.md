# ADR-001: Stack

- **Status:** aceita (dez/2026)
- **Especificação:** docs/especificacao/02-arquitetura.md (2.5)

## Contexto
Sistema de agendamento para uma barbearia, mantido por uma pessoa, com dados pessoais de clientes e segredos (Resend, banco) que não podem ir ao navegador.

## Decisão
Next.js (App Router) + React + TypeScript estrito, Postgres (Neon), Better Auth, Resend, Upstash, Netlify (tabela 2.1 da especificação). Testes de integração usam Postgres real (docker compose localmente; Postgres instalado no container na nuvem, via scripts/test-db.sh). Os papéis do banco (app_migrator, app_runtime, app_readonly) são criados uma vez por ambiente com db/roles.sql, sem senha no repositório. CSP com nonce em todas as páginas, o que exige renderização dinâmica: a landing é dinâmica, com cache de dados de 1h (decisão D1).

## Alternativas descartadas
- SPA React + API separada: dois deploys e segredos expostos ao navegador.
- CSP com unsafe-inline: proibido por 05, 5.10.
- Testcontainers: o Docker não roda nas sessões na nuvem.

## Consequências
Um projeto e um deploy. Cada página tem custo de renderização no servidor (irrelevante neste tamanho). Next 16: o arquivo de middleware chama-se proxy.ts.
