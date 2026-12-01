# Modelo de ameaças

Fonte: docs/especificacao/05-autenticacao-e-seguranca.md (5.6). Lista viva: revisar a cada fase (ADR-007).


| Ameaça | Controle |
|---|---|
| Tomada da conta admin | Passkey/TOTP, rate limit, alertas de login, step-up |
| Força bruta no código de login | Limites da seção 5.5, código de uso único com validade curta |
| Descobrir quais e-mails são clientes (enumeração) | Resposta e tempo idênticos |
| Ver ou cancelar agendamento de outra pessoa (IDOR) | Checagem de dono em toda consulta (5.7) |
| Bot reservando todos os horários | Turnstile, e-mail verificado, limite de agendamentos em aberto, rate limit, admin pode bloquear cliente |
| Alterar preço ou papel pela requisição | Servidor calcula o preço; schemas Zod `.strict()` rejeitam campos extras |
| XSS e injeção de HTML em e-mails | Escape automático do React e do React Email, `dangerouslySetInnerHTML` proibido, CSP com nonce |
| SQL injection | Só queries parametrizadas pelo ORM; SQL cru revisado |
| CSRF | Cookie `SameSite`, checagem de `Origin` em toda mutação |
| Esgotar a cota de e-mail (negação de serviço) | Teto global diário (5.5) |
| Vazamento de segredos | Só em variáveis de ambiente, secret scanning, nada no bundle do cliente |
| Dependência vulnerável ou maliciosa | Seção 5.10 |
| Perda ou sequestro de dados | Backups, privilégio mínimo no banco (5.9) |

