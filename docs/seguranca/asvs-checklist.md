# Checklist OWASP ASVS nível 2 (início, fase 2)

Marca o que já está atendido, o que depende de fases futuras e o que não se aplica. Cada linha aponta o teste ou o documento que a sustenta. Atualizar a cada fase; a versão final entra no checklist de lançamento (`docs/especificacao/10-operacao.md`, 10.10).

Legenda: ✅ atendido e testado · 🟡 parcial · ⏳ fase futura · ➖ não se aplica

## V2 Autenticação

| Item | Estado | Evidência |
|---|---|---|
| Login do cliente sem senha, código de 6 dígitos, 10 min, uso único, hash, 5 erros invalidam | ✅ | `tests/integration/auth/login.test.ts`, `security/matrix.test.ts` (expirado) |
| Anti-enumeração (pedir código é idêntico para e-mail conhecido e desconhecido) | ✅ | `login.test.ts` |
| Captcha antes de enviar código e no login de senha (host e ação conferidos) | ✅ | `login.test.ts` (captcha); real no deploy (10.10) |
| Senha de funcionário: mínimo de 12 caracteres, checagem de vazamento (HIBP), hash do Better Auth | ✅ | `auth-options.ts` (`haveIBeenPwned`, `minPasswordLength`); HIBP real só no deploy |
| MFA obrigatório para funcionário (TOTP + passkey), códigos de recuperação de uso único | ✅ | `tests/e2e/auth-staff.spec.ts` |
| Senha provisória gerada pelo sistema, mostrada uma vez, troca obrigatória | ✅ | `staff-bootstrap.test.ts`, E2E |
| Limite de tentativas com espera progressiva, sem bloqueio permanente; falha fechada em login | ✅ | `tests/unit/shared/ratelimit*.test.ts`, `auth/rate-limit.test.ts` |
| Recuperação de conta de funcionário (perdeu celular e passkey) | 🟡 | códigos de recuperação; o runbook de recuperação do admin é da fase 7 |
| Reautenticação para ação sensível | ✅ | `staff-routes.test.ts`, E2E (step-up) |
| Alerta de dispositivo novo e de mudança de segurança | ✅ | `staff-events.test.ts` |

## V3 Sessão

| Item | Estado | Evidência |
|---|---|---|
| Sessão no servidor, revogável; logout invalida | ✅ | `security/matrix.test.ts` |
| Cookie `httpOnly`, `SameSite=Lax`, `Secure`, `__Host-` em produção | 🟡 | `auth/cookies.test.ts`; `__Host-` conferido de verdade só no deploy |
| Expiração por inatividade e teto absoluto de staff (30 min / 8 h); cliente 30 dias deslizante | ✅ | `session-policy.test.ts`, `require-session.test.ts`, E2E |
| Status/papel relidos a cada requisição (bloqueio imediato) | ✅ | `require-session.test.ts` |
| Token trocado no login (sem fixação de sessão) | ✅ | comportamento do Better Auth; sessão nova a cada login |
| "Encerrar outras sessões" | ✅ | `staff-routes.test.ts`, E2E |

## V4 Controle de acesso

| Item | Estado | Evidência |
|---|---|---|
| Negar por padrão; papel conferido no servidor em toda rota | ✅ | `security/matrix.test.ts` (papel × tipo de rota) |
| Papel e status nunca vêm do navegador | ✅ | `clients/profile.test.ts`, `auth/login.test.ts`, `auth/staff-bootstrap.test.ts` |
| Criar admin só por linha de comando | ✅ | `staff-bootstrap.test.ts` |
| Dono do recurso (IDOR) | ⏳ | fase 3 (agendamentos) |
| CSRF (Origin) em toda mutação | ✅ | `route-core.test.ts`, `clients/profile.test.ts` |

## V5 Validação e saída

| Item | Estado | Evidência |
|---|---|---|
| Zod estrito, limites de tamanho, corpo ≤ 16 KB | ✅ | `route-core.test.ts`, `profile.test.ts` |
| Erros sem stack, SQL ou parâmetros | ✅ | `route-core.test.ts` |
| `dangerouslySetInnerHTML` proibido | ✅ | regra de lint |
| CSP com nonce, sem `unsafe-inline` em script | ✅ | `headers.test.ts`, E2E (sem violação) |

## V7 Registro e auditoria

| Item | Estado | Evidência |
|---|---|---|
| Sem dado pessoal em log (e-mail, telefone, senha, código) | ✅ | `logger.test.ts`, `route-core.test.ts`, `staff-events.test.ts` |
| Auditoria append-only, IP só em HMAC, saneamento de segredos | ✅ | `audit/record-audit.test.ts`, `sanitize.test.ts` |
| Alertas de pico de falha de login e 5xx | ⏳ | fase 7 (Sentry e monitor) |

## V8 Proteção de dados

| Item | Estado | Evidência |
|---|---|---|
| Minimização (nome, e-mail, WhatsApp) | ✅ | schema e `ProfileInput` |
| Segredos só em variáveis de ambiente; nenhuma chave de teste em produção | ✅ | `env.test.ts` |
| Exportar e excluir dados do titular | ⏳ | fase 6 |

## V13 API e V14 Configuração

| Item | Estado | Evidência |
|---|---|---|
| Headers de segurança em toda resposta (inclui `/api` e 404) | ✅ | `headers.test.ts`, `e2e/smoke.spec.ts` |
| Usuário da aplicação sem DDL; migrations por outro papel | ✅ | `db/grants.test.ts` |
| Dependências: `pnpm audit`, secret scanning, CodeQL no CI | ✅ | `.github/workflows` |
| ZAP baseline no deploy preview | ⏳ | fase 7 |
