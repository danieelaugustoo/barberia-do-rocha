# 05. Autenticação e segurança

Base: **OWASP Top 10** e **OWASP ASVS nível 2**.

## 5.1 Princípios

**Segurança é o requisito número 1 deste projeto**: o sistema guarda dados pessoais de clientes (nome, e-mail, WhatsApp, histórico). Em qualquer conflito entre "mais simples" e "mais seguro", me pergunte. Na dúvida, fique com o mais seguro.

Não implemente criptografia, hash de senha, geração de código ou gestão de sessão à mão: use os recursos do **Better Auth** e configure-os conforme abaixo. Antes de configurar, confira na documentação atual da biblioteca os nomes das opções e os valores padrão.

## 5.2 Cliente (sem senha, sem burocracia)
- Login por **código de 6 dígitos enviado por e-mail**. Login com Google é opcional.
- No primeiro acesso, pedir só **nome, e-mail e WhatsApp**.
- O código:
  - é gerado com gerador aleatório criptográfico;
  - expira em **10 minutos** e só pode ser usado **uma vez**;
  - é guardado **só como hash**;
  - é invalidado quando o cliente pede um código novo;
  - é invalidado depois de **5 tentativas erradas**.
- **Anti-enumeração:** pedir código responde sempre "Se o e-mail estiver correto, enviamos um código", com o mesmo tempo de resposta, exista o e-mail ou não.
- **Cloudflare Turnstile** (CAPTCHA invisível) antes de enviar o código, validado no servidor.

## 5.3 Admin (barreira máxima)
- **Admins: o André Rocha e o desenvolvedor.** Contas admin são criadas **só pela linha de comando** (`pnpm admin:create`). Nunca por cadastro público, e o papel nunca vem do navegador.
- **Barbeiro funcionário:** convidado pelo admin no painel (com step-up). No primeiro acesso, cadastra passkey e TOTP, com as mesmas exigências do admin (sessão, alertas, recuperação), porque também vê dados de clientes.
- **Funcionário nunca entra pelo código de e-mail** (sem senha, TOTP nem passkey): o código não é enviado para e-mail de funcionário (a resposta ao navegador é idêntica à de qualquer e-mail) e, mesmo com um código válido na mão, a sessão de funcionário não nasce por esse caminho.
- Método principal: **passkey** (WebAuthn: digital ou Face ID do celular, imune a phishing).
- Método reserva: senha + **TOTP obrigatório** (app autenticador), mais códigos de recuperação de uso único guardados com hash.
- Senha:
  - mínimo de 12 caracteres, sem regras de composição chatas;
  - bloqueada se aparecer em vazamentos conhecidos (Have I Been Pwned, consulta por k-anonimidade);
  - hash com o algoritmo forte da biblioteca (scrypt ou Argon2id).
- Sessão admin: **8h no máximo** e **30 min de inatividade**.
- **Reautenticação (step-up)** para ações sensíveis: alterar preços, excluir cliente, mudar 2FA, criar outro admin.
- **E-mail de alerta** ao admin a cada login em dispositivo novo e a cada mudança de senha, passkey ou 2FA.
- Tela de sessões ativas, com botão "encerrar todas".
- **Senha provisória e inscrição obrigatória (implementado na fase 2):**
  - `pnpm admin:create` gera uma senha provisória de 24 caracteres (base62, aleatória do sistema), mostra **uma única vez** e grava só o hash do Better Auth; a conta nasce com `must_change_password`. A CLI recusa `--role CLIENT`, banco que não é local e `NODE_ENV=production` sem `ALLOW_STAFF_CREATE`, e registra `staff.created` na auditoria (sem senha e sem e-mail).
  - Funcionário só é considerado **inscrito** com a senha provisória trocada, TOTP ativado e ao menos uma passkey. Antes disso, só `/admin/seguranca` (e as rotas de inscrição) funcionam: `/admin/*` redireciona para lá e a API de funcionário responde 403 `ENROLLMENT_REQUIRED`.
  - A inscrição é checada **a cada requisição** (`requireSession`), não só no login.
  - `trustDevice` do 2FA (confiar no navegador por 30 dias) fica **neutralizado** (validade de 1 s): contradiz a sessão de 8 h.
  - Mudança de senha encerra as outras sessões; os códigos de recuperação (10) aparecem uma vez, valem uma vez e ficam com hash.
  - O app **não** gera QR code (exigiria dependência nova): mostra a chave de configuração e o link `otpauth://`.

## 5.4 Sessões
- Sessões **guardadas no banco**, revogáveis a qualquer momento. Logout invalida a sessão no servidor, não só no navegador.
- Cookie com prefixo `__Host-`, `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/`.
- O token da sessão é trocado no login e em qualquer mudança de privilégio (proteção contra session fixation).
- **Política de sessão (implementada na fase 2, `requireSession`):**
  - cliente: 30 dias, renovada com o uso (deslize), **sem teto absoluto**;
  - admin e barbeiro: **30 min de inatividade** e **8 h no total** (`max_expires_at`), mesmo com uso contínuo;
  - o status (`ACTIVE`/`BLOCKED`/`ANONYMIZED`), o papel e a inscrição são relidos do banco **a cada requisição**: conta bloqueada perde o acesso na chamada seguinte;
  - sessão "recente" (criada há menos de 10 min) vale para ações sensíveis; se vencida, 403 `STEP_UP_REQUIRED` e a tela pede para confirmar a identidade (senha + código do app, ou passkey);
  - o deslize do Better Auth fica desligado (`disableSessionRefresh`): quem estende a sessão é a nossa camada, por papel.
- **Sessão sem IP e sem User-Agent no banco** (minimização, 5.9): o Better Auth não os grava; o alerta de dispositivo novo lê o cabeçalho na hora e guarda só o HMAC de navegador+sistema. A sessão que **substitui** outra (troca de senha, ativar 2FA) herda o início e o teto da antiga: a senha sozinha não renova o frescor (step-up) nem as 8 h. Trocar a senha pela mesma senha é recusado.
- **Detecção de produção:** `NODE_ENV=production`, `NETLIFY`, `AWS_LAMBDA_FUNCTION_NAME` ou `CONTEXT` de produção/preview ligam o regime estrito (nada de desvio de teste, tudo obrigatório): `NODE_ENV` sozinho tem padrão `development` e falharia aberto. Conferir no deploy qual desses sinais a Netlify define no runtime.
- **Limitações conhecidas (aceitas):** a identificação do dispositivo (navegador+sistema) vem de um cabeçalho que o cliente controla, então quem tem a credencial e usa o mesmo navegador/sistema não dispara o alerta; os códigos de recuperação ficam **cifrados** (`BETTER_AUTH_SECRET`), não em hash, porque o Better Auth só oferece formas reversíveis.
- **Cookies:** o prefixo `__Host-` (com `Secure`, `Path=/` e sem `Domain`) só é ligado **em produção** (HTTPS); em `http://localhost` o prefixo quebraria o login. Confirmar no deploy real (10.10).

## 5.5 Força bruta e rate limiting
Contadores no **Upstash Redis**, nunca em memória: funções serverless não compartilham memória entre si.

Políticas nomeadas, usadas pelo `withRoute({ rateLimit })` de `04-backend-api.md`. Todos os limites são de janela deslizante e ficam num único arquivo de configuração.

| Política | Onde | Limite sugerido | Chave |
|---|---|---|---|
| `otp-request` | Pedir código de login | 3 a cada 15 min / 10 por hora | por e-mail / por IP |
| `otp-verify` | Verificar código | 5 erros por código; 10 por hora; 30 por hora | por código / por e-mail / por IP |
| `admin-login` | Login admin por senha | 5 a cada 15 min, com espera progressiva | por conta e por IP |
| `admin-second-factor` | TOTP, código de recuperação e passkey do admin | 10 a cada 15 min, com espera progressiva | por IP (não há e-mail no corpo; a trava por conta é do Better Auth) |
| `booking` | Criar, cancelar, encaixe | 10 por hora | por usuário |
| `profile` | Completar e editar perfil | 10 por hora | por usuário |
| `sensitive` | Exportar dados, excluir conta | 3 por dia | por usuário |
| `read` | Leituras autenticadas | 120 por minuto | por usuário |
| `global` | Qualquer rota | 100 por minuto | por IP |

Se o Upstash ficar fora do ar: as políticas de **login** (`otp-*`, `admin-login`) **falham fechadas** e recusam com 503 e mensagem amigável; as demais falham abertas e mandam alerta. Assim uma queda do Redis não vira brecha de força bruta.

- **Espera progressiva** (backoff exponencial), nunca bloqueio permanente da conta. Bloqueio permanente deixaria um atacante trancar um cliente de propósito.
- Resposta **429** com `Retry-After` e mensagem amigável em pt-BR.
- **Teto global diário de códigos de login** abaixo da cota do Resend (padrão de 40 dos 100 e-mails/dia do plano grátis, configurável em `otp_daily_cap`; ver `08-notificacoes.md` 8.4), com alerta ao admin. Sem isso, um atacante esgota a cota e ninguém mais consegue logar nem receber confirmação. Reserve parte da cota para confirmações de agendamento.
- **Ordem e custo (fase 2):**
  - o limite **global** e o de **IP** vêm primeiro e param ao negar: quem já foi barrado não gasta o balde de ninguém;
  - o balde por **e-mail/conta** só conta depois que o **captcha** passou (plugin `identity-limit`, depois do captcha): um anônimo sem token não trava o login de outra pessoa;
  - `otp-verify` (sem captcha) conta por **e-mail+IP** (10 por hora) e por IP (30 por hora), e não só por e-mail: assim um anônimo só esgota o próprio balde, nunca o da vítima. A adivinhação segue limitada pelos 5 erros por código e pelos 3 códigos por 15 min por e-mail. Risco aceito: 5 erros ainda invalidam o código vigente (regra do Better Auth, 5.2); a vítima pede outro, com captcha;
  - o teto diário de códigos é checado antes do captcha e do envio (resposta 429 honesta), e consumido só quando o e-mail realmente sai.
- IP do cliente: só pelo header confiável da plataforma (na Netlify, `x-nf-client-connection-ip`; confirme na documentação). Nunca use o `X-Forwarded-For` cru, que o atacante pode forjar.

## 5.6 Modelo de ameaças
Antes de codar, registre o modelo de ameaças em `docs/seguranca/modelo-de-ameacas.md` (ADR-007). Ponto de partida:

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

## 5.7 Autorização
- **Negar por padrão.** Todo acesso a dados passa por uma camada de acesso a dados (DAL) com `import "server-only"`. Cada função recebe a sessão e verifica **papel + dono do recurso**.
- **O middleware do Next.js não é barreira de segurança**: só redireciona para melhorar a experiência. A checagem real fica em cada route handler, Server Action e consulta. Lembrete: a CVE-2025-29927 permitia pular o middleware.
- **Server Actions são endpoints POST públicos.** O MVP não usa Server Actions (ADR-003). Se alguma for adicionada, valide a entrada e a autorização dela como se fosse uma API.
- Recurso de outro usuário responde **404**, não 403 (não revela que existe).
- IDs não sequenciais (UUID), mas sem contar com isso como proteção.

### Matriz de permissões

| Ação | Visitante | `CLIENT` | `BARBER` | `ADMIN` |
|---|---|---|---|---|
| Ver landing, preços, páginas legais | ✓ | ✓ | ✓ | ✓ |
| Ver horários livres | — | ✓ | ✓ | ✓ |
| Agendar e cancelar **para si** | — | ✓ (regras de 01) | — | — |
| Ver os próprios agendamentos, exportar e excluir os próprios dados | — | ✓ | — | — |
| Montar a semana e bloqueios parciais | — | — | Só a própria | Todas |
| Ver a agenda | — | — | Só a própria | Todas |
| Encaixe, concluir (pago ou pendente), registrar recebimento, falta, cancelar, corrigir até 7 dias | — | — | Só na própria agenda | ✓ |
| Buscar clientes e ver a ficha (nome, telefone, histórico) | — | — | ✓ | ✓ |
| Criar, pagar e cancelar plano; converter para crédito | — | — | — | ✓ |
| Bloquear e desbloquear cliente | — | — | — | ✓ (step-up) |
| Exceções do calendário (fechar dia, trabalhar em feriado) | — | — | — | ✓ |
| Configurações e preços | — | — | — | ✓ (step-up nas escritas sensíveis) |
| Relatórios e auditoria | — | — | — | ✓ |
| Convidar e desativar barbeiro | — | — | — | ✓ (step-up) |
| Criar outro admin | — | — | — | Só pela linha de comando (`pnpm admin:create`) |

Cada linha desta matriz vira um teste de autorização (5.13).

## 5.8 Entrada, saída e erros
- Zod `.strict()` em toda entrada, com limite de tamanho em todo campo de texto e limite de tamanho do corpo da requisição.
- Normalizar e-mail (minúsculas, sem espaços) e telefone (formato E.164).
- Erros para o usuário: mensagem amigável e um id de correlação. **Nunca** stack trace, SQL ou mensagem crua do banco.

## 5.9 Dados pessoais e LGPD
- **Minimização:** só nome, e-mail, WhatsApp e histórico de agendamentos. Não coletar CPF, data de nascimento nem endereço.
- **Base legal:** execução de contrato para o agendamento. Consentimento separado e opcional (opt-in desmarcado) para promoções.
- **Papéis:** a barbearia é a controladora dos dados; quem desenvolve e mantém o sistema é operador.
- Política de privacidade e termos em linguagem simples, com link no cadastro.
- **Direitos do titular:** exportar os próprios dados (JSON) e excluir a conta. Na exclusão, anonimizar os agendamentos passados que precisam ficar para os relatórios financeiros.
- **Criptografia:**
  - em trânsito: HTTPS com HSTS, e conexão com o banco usando `sslmode=verify-full`;
  - em repouso: padrão do provedor do banco.
- **Logs e Sentry sem dados pessoais:** mascarar e-mail e telefone, `sendDefaultPii: false`, scrubbing de headers e cookies.
- **Privilégio mínimo no banco:**
  - um usuário da aplicação sem permissão de DDL nem de `DROP`;
  - um usuário separado só para migrations;
  - a tabela de auditoria é **append-only**: a aplicação não tem `UPDATE` nem `DELETE` nela.
- **Backups:** point-in-time recovery do provedor mais um export periódico criptografado. Teste de restauração documentado e executado antes do lançamento.
- Dados de produção **nunca** vão para dev nem para preview. Seeds só com dados falsos.

## 5.10 Plataforma, segredos e cadeia de suprimentos
- **Headers de segurança:**
  - CSP com nonce, sem `unsafe-inline` para scripts;
  - HSTS de 1 ano com `includeSubDomains`;
  - `frame-ancestors 'none'`;
  - `X-Content-Type-Options: nosniff`;
  - `Referrer-Policy: strict-origin-when-cross-origin`;
  - `Permissions-Policy` desligando câmera, microfone e geolocalização;
  - `Cross-Origin-Opener-Policy: same-origin`.
- Sem CORS: o front e a API ficam na mesma origem.
- Páginas do admin com `noindex`.
- **Segredos:**
  - só nas variáveis de ambiente da Netlify, separadas por contexto; os de produção existem só no contexto de produção;
  - chave do Resend com permissão apenas de envio, restrita ao domínio;
  - procedimento de rotação de chaves documentado.
- **Next.js e React sempre na última versão de correção.** Os dois já tiveram falhas críticas:
  - CVE-2025-29927, que permitia pular o middleware;
  - CVE-2025-55182 ("React2Shell"), execução remota de código sem login em Server Components, explorada ativamente em dezembro de 2025.
- **Dependências:**
  - `pnpm` com lockfile versionado, sem executar scripts de instalação de dependências, exceto os liberados explicitamente;
  - poucas dependências; justificar cada uma nova.
- **CI:**
  - Dependabot;
  - `pnpm audit` que falha em vulnerabilidades altas ou críticas;
  - GitHub secret scanning com push protection;
  - CodeQL ou Semgrep;
  - GitHub Actions fixadas por SHA e com `permissions` mínimas.

## 5.11 E-mail
- SPF, DKIM e DMARC no domínio. Começar com DMARC `p=none` com relatórios e subir para `quarantine`/`reject`.
- E-mails levam só o necessário. Links de ação abrem o app logado ou usam um token assinado, curto e de uso único.
- Dados do usuário (ex.: o nome) sempre escapados nos templates.

## 5.12 Monitoramento e resposta a incidentes
- **Log de auditoria** de logins admin (sucesso e falha) e de mudanças de preço, plano, papel e configuração, além de exclusões.
- **Alertas** (e-mail ou Sentry) para:
  - pico de falhas de login;
  - rate limit estourando;
  - cota do Resend acima de 80%;
  - aumento de erros 5xx.
- **Plano de resposta a incidentes** curto em `docs/`:
  - como revogar todas as sessões;
  - como rotacionar as chaves;
  - como restaurar o backup;
  - como comunicar a **ANPD e os titulares em até 3 dias úteis** (Resolução CD/ANPD nº 15/2024; agente de pequeno porte pode ter prazo em dobro);
  - como registrar o incidente e guardar o registro por 5 anos.

## 5.13 Verificação de segurança
- Checklist **OWASP ASVS nível 2** em `docs/`, marcando o que foi atendido, o que não se aplica e por quê.
- **Testes automatizados obrigatórios:**
  - o cliente A não lê, não cancela e não altera agendamento do cliente B (API e Server Actions);
  - cliente e barbeiro não acessam rotas nem ações de admin;
  - código expirado, reutilizado ou errado 5 vezes é rejeitado;
  - os rate limits devolvem 429;
  - campo extra no corpo (`role`, `priceCents`, `userId`) é rejeitado;
  - sessão depois do logout não funciona;
  - a resposta de "pedir código" é idêntica para e-mail cadastrado e não cadastrado;
  - os headers de segurança estão presentes.
- **Cobertura automatizada (fase 2):** `tests/integration/security/matrix.test.ts` testa a matriz de permissões de 5.7 contra o `requireSession` e **falha se algum item desta lista perder o teste nomeado** (`it("5.13: …")`) que o cobre. O checklist ASVS fica em `docs/seguranca/asvs-checklist.md`.
- **OWASP ZAP baseline scan** contra o deploy preview, no CI.
- **Antes do lançamento:**
  - Mozilla Observatory nota A ou mais;
  - SSL Labs nota A+;
  - revisão completa com a skill `/security-review`;
  - restauração de backup testada.
