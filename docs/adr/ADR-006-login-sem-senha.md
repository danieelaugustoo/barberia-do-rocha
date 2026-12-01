# ADR-006: Login do cliente sem senha; admin com passkey/TOTP

- **Status:** aceita (dez/2026)
- **Especificação:** docs/especificacao/02-arquitetura.md (2.5)

## Contexto
Clientes têm pouca paciência para cadastro; admins acessam dados pessoais.

## Decisão
Cliente entra com código de 6 dígitos por e-mail (validade 10 min, uso único, hash, 5 tentativas). Admin e barbeiro usam passkey ou senha + TOTP obrigatório, com códigos de recuperação (05, 5.2 e 5.3).

## Alternativas descartadas
- Senha para o cliente: atrito e risco de reuso de senha.

## Consequências
Dependência do e-mail para entrar; cota do Resend precisa de teto para códigos.
