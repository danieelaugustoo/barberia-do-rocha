# Registro da fase 2 (autenticação)

Resultado da execução do plano `2026-12-01-fase-2-autenticacao.md` (16 tarefas) e de duas revisões independentes (Opus): o checkpoint 1 (Tasks 1 a 8) e o checkpoint 2 (Tasks 9 a 14 e as correções do primeiro).

## Estado
- Tarefas 1 a 16 concluídas. No fim: 506 testes unitários (100% de cobertura nas regras de negócio), 210 de integração (Postgres real) e 48 de E2E (celular e desktop, com autenticador virtual WebAuthn, TOTP, axe e teclado).
- Revisões: 2 críticos, 8 importantes e vários menores. **Todos os críticos e importantes foram corrigidos**, cada um com teste que falhava antes.
- Entregue: login do cliente por código, cadastro com termos, sessão por papel, limites de tentativas (Upstash/memória), Turnstile, auditoria, alertas de dispositivo novo, criação de funcionário pela CLI, telas de login e inscrição de funcionário (senha, app autenticador, passkey, códigos de recuperação), matriz de permissões testada e checklist ASVS inicial.

## O que as revisões acharam e foi corrigido
| # | Problema | Correção |
|---|---|---|
| R1-C1 | Rotas de redefinição de senha do plugin de código ficaram ligadas: dava para tomar a conta de qualquer cliente (a rota cria conta de senha) | Lista de caminhos permitidos (o resto é 404) e `disabledPaths` do plugin de código e do admin |
| R1-I1 | Anônimo sem captcha esgotava o balde de limite do e-mail da vítima | Limite global e de IP primeiro e para ao negar; balde por e-mail/conta só depois do captcha |
| R1-I2/I3 | Log de erro vazava e-mail e telefone pela pilha; logger do Better Auth sem saneamento | Só linhas `at` da pilha, código do Postgres em `cause`, logger do Better Auth sem argumentos |
| R2-C1 | **Funcionário entrava só com o código de e-mail**, sem senha, TOTP nem passkey (e a sessão nascia "fresca") | O código não é enviado a funcionário (resposta idêntica) e a sessão de funcionário não nasce pelo caminho do código |
| R2-I1 | Anônimo trancava o login de um cliente por ~1 h (verificação por e-mail, sem captcha) | `otp-verify` por e-mail+IP e por IP |
| R2-I2 | A senha sozinha renovava o frescor (step-up) e o teto de 8 h, e a "troca" da provisória podia ser pela mesma senha | Sessão substituta herda início e teto; mesma senha recusada; endpoints que conferem a senha com limite por IP |
| R2-I3 | Travas de produção dependiam de `NODE_ENV` (padrão `development`): falhavam abertas | Produção detectada também por `NETLIFY`, `CONTEXT` e `AWS_LAMBDA_FUNCTION_NAME` |
| R2-I4 | Tabela `session` guardava IP puro e User-Agent de todos | `disableIpTracking` e User-Agent nulo; alerta de dispositivo lê o cabeçalho na hora |
| R2-M1, M3, M7 | Senha certa de quem tem 2FA virava "login" na auditoria; saneamento fraco para `apiKey`, `pwd`, `ip` etc.; nome e imagem aceitos do navegador | Corrigidos |

## Menores adiados (não bloqueiam a fase 3)
- **Alerta "app autenticador ativado"** sai em `/two-factor/enable`, mas o 2FA só liga no `verify-totp`; o aviso é um pouco precoce.
- **Corpo sem limite de 16 KB** nas rotas do Better Auth com política `global` (negação de serviço pequena).
- **Clientes conseguem cadastrar passkey** pelos caminhos `/passkey/*` (não é brecha; não está na especificação). Restringir por papel.
- **`/admin/seguranca` não lista as sessões ativas** (mostra só "Encerrar as outras"); lista com dispositivo e data fica para a fase de painel.
- Do checkpoint 1: bloqueio de cliente deve revogar sessões na mesma operação (`revokeAllSessions`, fase do admin); `incr`+`expire` do limitador não são atômicos; alerta se faltar o header de IP; aviso ao admin a 80% do teto de códigos; o `global` só vale depois de sessão e CSRF.
- Sem QR code do app autenticador (exigiria dependência nova, depende de aprovação): a tela mostra a chave e o link `otpauth://`.
- Limitações documentadas em 05 (5.3/5.4): identificação do dispositivo é forjável; códigos de recuperação ficam cifrados, não em hash.

## Decisões tomadas pelo executor (para o dono revisar)
- **`otp-verify` por e-mail+IP**: troca a chave do limite da 5.5 (era só por e-mail) porque, sem captcha, permitia trancar o login alheio. A adivinhação continua limitada pelos 5 erros por código e pelos 3 códigos por 15 min.
- Dependência nova de desenvolvimento: `@axe-core/playwright` (prevista na spec 02 e exigida pelo plano).
- Nenhum "modo de teste" desliga controle em produção: `TURNSTILE_VERIFY_URL`, `TEST_SKIP_PWNED_CHECK`, `EMAIL_DRIVER=file` e a chave `stub` são recusados quando o ambiente é de produção (inclusive por sinais da Netlify).
- O E2E sobe o build de produção com `NODE_ENV=test` (e-mail em arquivo, Redis em memória, captcha simulado, HIBP desligado por não haver internet); cookies, CSP e demais controles são os mesmos. Tempo (sessão de 11 min, parada, teto de 8 h) é simulado alterando datas no banco do E2E, não o relógio do servidor.
- `/admin/(painel)/layout.tsx` em vez de `admin/layout.tsx` (o plano) para `/admin/entrar` não cair em laço de redirecionamento.
- `/security-review` não rodou como skill (só analisa mudanças pendentes e tudo estava commitado); as duas revisões Opus cobriram o papel.

## A verificar no deploy (fase 7)
Header `x-nf-client-connection-ip` na Netlify; cookies `__Host-`; Turnstile real (script, ação, hostname); HIBP com internet; papel `app_migrator` e `sslmode=verify-full` no Neon; qual sinal de produção a Netlify define no runtime (`NETLIFY`, `CONTEXT`, `AWS_LAMBDA_FUNCTION_NAME`). Lista também em `docs/especificacao/10-operacao.md` (10.10).

## Próximo passo
Plano da fase 3 (agendamento), com a trava por cliente (`pg_advisory_xact_lock`) e o `excludeId` de `checkClientLimits`.
