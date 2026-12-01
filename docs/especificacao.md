# Especificação: Barbearia do Rocha

> Documento de referência do projeto. Também serve de prompt inicial: numa sessão nova, peça "leia docs/especificacao.md e siga".

Você é um engenheiro de software sênior full-stack. Vamos construir juntos um sistema web de agendamento para uma barbearia pequena (um dono/barbeiro, talvez mais barbeiros no futuro). Quero um produto **simples, funcional e com padrão de mercado**: código limpo, seguro, testado e fácil de manter por uma pessoa só.

**Antes de escrever qualquer código:**
1. Leia todo este documento.
2. Use a skill de **grilling** para me pressionar nas perguntas da seção "Decisões em aberto" e em qualquer outra lacuna que encontrar.
3. Proponha um plano de implementação em fases, com o modelo de dados e a estrutura de pastas, e espere minha aprovação.

A seção 12 diz qual skill e qual modelo usar em cada etapa.

---

## 1. Contexto do negócio

A barbearia oferece um serviço único: **corte + barba + sobrancelha**.

Há dois tipos de cliente:

| Tipo | Como funciona | Preço |
|---|---|---|
| **Avulso (padrão)** | Agenda e paga por atendimento | R$ 25,00 por atendimento |
| **Mensalista** | Plano mensal com direito a **4 atendimentos por mês** | R$ 85,00 por mês |

**Regra sazonal de dezembro:**
- Em dezembro (festas de fim de ano), o avulso custa **R$ 35,00**.
- Em dezembro **não existe plano mensalista**: o plano não é vendido nem renovado, e quem é mensalista agenda como avulso pagando R$ 35,00.

### Regras de negócio que o sistema deve garantir
- **O preço é definido pela data do atendimento, não pela data em que foi agendado.** Um agendamento feito em 28/11 para 03/12 custa R$ 35 e não pode usar crédito do plano.
- O preço cobrado é **gravado no agendamento** no momento da criação (snapshot). Mudanças futuras de preço não alteram agendamentos já feitos.
- Valores monetários sempre em **centavos (inteiro)**, nunca float.
- Preços e regras sazonais **não podem ficar fixos no código**: devem vir de uma tabela de regras de preço (com vigência de/até e um campo dizendo se o plano mensalista vale naquele período), editável no painel admin. Dezembro entra como dado inicial (seed).
- O ciclo do mensalista é o **mês do calendário** (fuso `America/Sao_Paulo`). Créditos não usados **não acumulam** para o mês seguinte.
- Contam como crédito usado os agendamentos confirmados, concluídos e os de não comparecimento (no-show). Cancelamento dentro do prazo devolve o crédito.
- Política de cancelamento: o cliente pode cancelar até **X horas** antes (configurável, sugestão: 2h). Depois disso, só o admin cancela.
- Limite de agendamentos futuros em aberto por cliente avulso (configurável, sugestão: 2) para evitar abuso.
- **Nunca** pode haver dois agendamentos no mesmo horário para o mesmo barbeiro, nem com requisições simultâneas. Isso deve ser garantido **no banco de dados**, não só na aplicação.
- Todas as datas são gravadas em UTC e exibidas em `America/Sao_Paulo`.

---

## 2. Stack recomendada

Escolhi uma stack full-stack em TypeScript para ter um único projeto e um único deploy. Um React puro (SPA) não serve sozinho: precisamos de servidor para guardar segredos (chave do Resend, banco), aplicar regras de preço e autorização, e garantir idempotência.

| Camada | Tecnologia |
|---|---|
| Framework | **Next.js (App Router) + React + TypeScript** em modo `strict` |
| UI | **Tailwind CSS + shadcn/ui** (componentes acessíveis, baseados em Radix) |
| Formulários e validação | **React Hook Form + Zod** (os mesmos schemas Zod validam no cliente e no servidor) |
| Banco | **PostgreSQL** (Neon ou Supabase) |
| ORM / migrations | **Drizzle ORM** (ou Prisma, se justificar) com migrations versionadas |
| Autenticação | **Better Auth** (login por código via e-mail, 2FA, controle de papéis, rate limit) |
| E-mail | **Resend + React Email** (templates em React) |
| Rate limiting | **Upstash Redis** (`@upstash/ratelimit`) |
| Jobs agendados | **Netlify Scheduled Functions** para lembretes e fila de e-mails (detalhes na seção 3) |
| Monitoramento | **Sentry** (erros) + logs estruturados (pino) |
| Testes | **Vitest** (unidade e integração), **Playwright** (E2E) |
| CI | GitHub Actions: lint, typecheck, testes e build em todo PR |
| Hospedagem | **Netlify** (o plano Free permite uso comercial; subir para o Personal se os créditos não bastarem). O banco fica fora da Netlify (Neon ou Supabase), para facilitar uma troca de hospedagem no futuro |

Use sempre as versões estáveis mais recentes. Se discordar de alguma escolha, argumente antes de trocar.

---

## 3. Arquitetura

- **Monólito modular** (não microserviços). Separe por domínio: `agendamentos`, `clientes`, `planos`, `precos`, `disponibilidade`, `notificacoes`, `auth`, `admin`.
- Em cada módulo, três camadas:
  - **domínio**: funções puras, sem I/O (cálculo de preço, elegibilidade do plano, geração de horários livres). É aqui que ficam as regras de negócio, 100% cobertas por teste.
  - **aplicação** (casos de uso): orquestra domínio + banco + e-mail, controla transações.
  - **infraestrutura**: banco, Resend, Redis.
- Componentes React **nunca** acessam o banco diretamente nem contêm regra de negócio.
- Operações de escrita críticas (criar e cancelar agendamento) expostas como **API REST versionada** (`/api/v1/...`) com route handlers, para suportar idempotência de forma explícita. Leituras simples podem usar Server Components.
- Respostas de erro padronizadas (RFC 9457, Problem Details) com mensagens amigáveis em pt-BR para o usuário final.
- Variáveis de ambiente validadas com Zod na inicialização; a aplicação não sobe se faltar alguma.

### Concorrência e integridade
- Use uma **exclusion constraint** do PostgreSQL (`EXCLUDE USING gist` com `tstzrange` por barbeiro, ignorando agendamentos cancelados) para impedir sobreposição de horários. Trate a violação como erro 409 amigável ("esse horário acabou de ser reservado").
- Ao consumir crédito do mensalista, faça a contagem e a inserção **na mesma transação**, com bloqueio de linha (`SELECT ... FOR UPDATE` na assinatura do mês), para que duas requisições simultâneas não usem o 5º crédito.

### API idempotente
- `POST /api/v1/appointments` e `POST /api/v1/appointments/:id/cancel` exigem o header **`Idempotency-Key`** (UUID gerado pelo cliente a cada tentativa de ação).
- Tabela `idempotency_keys`: chave, id do usuário, hash do corpo da requisição, status, resposta salva, expiração (24h).
  - Mesma chave + mesmo corpo → devolve a resposta original, sem criar nada novo.
  - Mesma chave + corpo diferente → 422.
  - Mesma chave ainda em processamento → 409.
- Webhooks futuros (pagamento) devem ser idempotentes pelo id do evento.

### E-mails confiáveis (padrão Outbox)
- Ao criar ou cancelar um agendamento, grave um registro na tabela `email_outbox` **na mesma transação**.
- Um job (cron a cada minuto) envia os pendentes pelo Resend, com retry e backoff exponencial, usando o id do outbox como **idempotency key do Resend** para nunca enviar e-mail duplicado.
- Falha no envio de e-mail nunca desfaz o agendamento.

### Hospedagem na Netlify
- Deploy do Next.js pelo adaptador oficial da Netlify (OpenNext). Não use o runtime legado v4 nem tutoriais antigos de "scheduled API routes".
- Os jobs agendados (envio do outbox e lembretes de 24h) **não podem ser rotas do Next.js**. Escreva-os como **Netlify Scheduled Functions** em `netlify/functions/`, com o cron definido no próprio arquivo ou no `netlify.toml`.
- Cada execução tem **limite de 30 segundos**: processe o outbox em lotes pequenos (ex.: 20 e-mails por execução) e deixe o resto para a próxima.
- Scheduled Functions rodam **só no deploy de produção**. Para testar, chame a lógica do job diretamente (é uma função comum da camada de aplicação) e use o botão "Run now" no painel da Netlify.
- Proteja as functions contra chamadas externas: elas só executam o job, sem receber parâmetros do usuário.
- Configure `netlify.toml` com os headers de segurança, as variáveis de ambiente separadas por contexto (produção / deploy preview) e deploy previews apontando para um **banco separado** (branch do Neon), nunca para o banco de produção.
- Ative alertas de uso de créditos no painel da Netlify.

---

## 4. Autenticação e sessões

**Segurança é o requisito número 1 deste projeto**: o sistema guarda dados pessoais de clientes (nome, e-mail, WhatsApp, histórico). Em qualquer conflito entre "mais simples" e "mais seguro", me pergunte. Na dúvida, fique com o mais seguro.

Não implemente criptografia, hash de senha, geração de código ou gestão de sessão à mão: use os recursos do **Better Auth** e configure-os conforme abaixo. Antes de configurar, confira na documentação atual da biblioteca os nomes das opções e os valores padrão.

### Cliente (sem senha, sem burocracia)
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

### Admin (barreira máxima)
- Contas admin são criadas **só por script de seed/CLI**. Nunca por cadastro público, e o papel nunca vem do navegador.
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

### Sessões
- Sessões **guardadas no banco**, revogáveis a qualquer momento. Logout invalida a sessão no servidor, não só no navegador.
- Cookie com prefixo `__Host-`, `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/`.
- O token da sessão é trocado no login e em qualquer mudança de privilégio (proteção contra session fixation).
- Cliente: sessão de 30 dias, renovada com o uso.

### Força bruta e rate limiting
Contadores no **Upstash Redis**, nunca em memória: funções serverless não compartilham memória entre si.

| Ação | Limite sugerido | Chave |
|---|---|---|
| Pedir código de login | 3 a cada 15 min / 10 por hora | por e-mail / por IP |
| Verificar código | 5 erros por código; 10 por hora; 30 por hora | por código / por e-mail / por IP |
| Login admin | 5 a cada 15 min, com espera progressiva | por conta e por IP |
| Criar ou cancelar agendamento | 10 por hora | por usuário |
| API em geral | 100 por minuto | por IP |

- **Espera progressiva** (backoff exponencial), nunca bloqueio permanente da conta. Bloqueio permanente deixaria um atacante trancar um cliente de propósito.
- Resposta **429** com `Retry-After` e mensagem amigável em pt-BR.
- **Teto global diário de códigos de login** abaixo da cota do Resend (no plano grátis, ~60 dos 100 e-mails/dia), com alerta ao admin. Sem isso, um atacante esgota a cota e ninguém mais consegue logar nem receber confirmação. Reserve parte da cota para confirmações de agendamento.
- IP do cliente: só pelo header confiável da plataforma (na Netlify, `x-nf-client-connection-ip`; confirme na documentação). Nunca use o `X-Forwarded-For` cru, que o atacante pode forjar.

---

## 5. Segurança (base: OWASP Top 10 e OWASP ASVS nível 2)

### 5.1 Modelo de ameaças
Antes de codar, registre um ADR curto com o modelo de ameaças. Ponto de partida:

| Ameaça | Controle |
|---|---|
| Tomada da conta admin | Passkey/TOTP, rate limit, alertas de login, step-up |
| Força bruta no código de login | Limites da seção 4, código de uso único com validade curta |
| Descobrir quais e-mails são clientes (enumeração) | Resposta e tempo idênticos |
| Ver ou cancelar agendamento de outra pessoa (IDOR) | Checagem de dono em toda consulta (5.2) |
| Bot reservando todos os horários | Turnstile, e-mail verificado, limite de agendamentos em aberto, rate limit, admin pode bloquear cliente |
| Alterar preço ou papel pela requisição | Servidor calcula o preço; schemas Zod `.strict()` rejeitam campos extras |
| XSS e injeção de HTML em e-mails | Escape automático do React e do React Email, `dangerouslySetInnerHTML` proibido, CSP com nonce |
| SQL injection | Só queries parametrizadas pelo ORM; SQL cru revisado |
| CSRF | Cookie `SameSite`, checagem de `Origin` em toda mutação |
| Esgotar a cota de e-mail (negação de serviço) | Teto global diário (seção 4) |
| Vazamento de segredos | Só em variáveis de ambiente, secret scanning, nada no bundle do cliente |
| Dependência vulnerável ou maliciosa | Seção 5.5 |
| Perda ou sequestro de dados | Backups, privilégio mínimo no banco (5.4) |

### 5.2 Autorização
- **Negar por padrão.** Todo acesso a dados passa por uma camada de acesso a dados (DAL) com `import "server-only"`. Cada função recebe a sessão e verifica **papel + dono do recurso**.
- **O middleware do Next.js não é barreira de segurança**: só redireciona para melhorar a experiência. A checagem real fica em cada route handler, Server Action e consulta. Lembrete: a CVE-2025-29927 permitia pular o middleware.
- **Server Actions são endpoints POST públicos.** Valide a entrada e a autorização de cada uma como se fosse uma API.
- Papéis com escopo mínimo: `BARBER` vê e opera a agenda, mas não altera preços, admins nem configurações. `ADMIN` faz tudo.
- IDs não sequenciais (UUID), mas sem contar com isso como proteção.

### 5.3 Entrada, saída e erros
- Zod `.strict()` em toda entrada, com limite de tamanho em todo campo de texto e limite de tamanho do corpo da requisição.
- Normalizar e-mail (minúsculas, sem espaços) e telefone (formato E.164).
- Erros para o usuário: mensagem amigável e um id de correlação. **Nunca** stack trace, SQL ou mensagem crua do banco.

### 5.4 Dados pessoais e LGPD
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

### 5.5 Plataforma, segredos e cadeia de suprimentos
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

### 5.6 E-mail
- SPF, DKIM e DMARC no domínio. Começar com DMARC `p=none` com relatórios e subir para `quarantine`/`reject`.
- E-mails levam só o necessário. Links de ação abrem o app logado ou usam um token assinado, curto e de uso único.
- Dados do usuário (ex.: o nome) sempre escapados nos templates.

### 5.7 Monitoramento e resposta a incidentes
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

### 5.8 Verificação de segurança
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
- **OWASP ZAP baseline scan** contra o deploy preview, no CI.
- **Antes do lançamento:**
  - Mozilla Observatory nota A ou mais;
  - SSL Labs nota A+;
  - revisão completa com a skill `/security-review`;
  - restauração de backup testada.

---

## 6. Funcionalidades

### Cliente (mobile-first)
- Agendar em **3 passos**: escolher dia → escolher horário livre → confirmar.
- Na confirmação, mostrar claramente o **preço** ou "**Usará 1 crédito do plano (restam 3 de 4)**". Em dezembro, avisar que o plano não vale e o preço é R$ 35.
- "Meus agendamentos": próximos e histórico, com botão de cancelar (respeitando o prazo).
- Card do mensalista: créditos restantes no mês e status do pagamento.
- Botões "Adicionar ao Google Agenda" / arquivo `.ics` e "Falar no WhatsApp".
- Perfil: editar nome e telefone, sair, excluir conta.

### Painel admin (protegido, desktop e mobile)
- **Agenda** do dia e da semana em visão de calendário, com status de cada horário.
- Ações no agendamento: marcar como concluído, no-show, cancelar, remarcar.
- Criar agendamento manual para cliente que chegou pessoalmente ou pediu pelo WhatsApp.
- **Clientes**: busca, histórico, promover/rebaixar mensalista, marcar mensalidade do mês como paga.
- **Configurações**: horário de funcionamento por dia da semana, duração do atendimento (sugestão: 40 min), intervalo de almoço, folgas e feriados (bloqueios), prazo de cancelamento, antecedência mínima e máxima para agendar.
- **Preços**: tabela de regras com vigência (já com o seed de dezembro).
- **Resumo do mês**: atendimentos realizados, no-shows, faturamento estimado (avulso + mensalidades pagas), mensalistas ativos.
- Log de auditoria consultável.

### E-mails (Resend + React Email, em pt-BR)
- Código de login.
- Confirmação de agendamento para o cliente (data, hora, preço ou crédito usado, endereço, link para cancelar, anexo `.ics`).
- Aviso de novo agendamento e de cancelamento para o barbeiro/admin.
- Cancelamento (para o cliente).
- Lembrete automático 24h antes (configurável).
- Domínio próprio no Resend com **SPF, DKIM e DMARC** configurados, para não cair em spam.

---

## 7. UI e UX

- **Mobile-first**: a maioria dos clientes vai usar pelo celular. Alvos de toque de no mínimo 44px, ações principais ao alcance do polegar.
- **PWA** instalável (manifest + ícone), para o cliente "ter o app" sem loja.
- Acessibilidade **WCAG 2.2 AA**: contraste, foco visível, navegação por teclado, labels, `aria-live` em mensagens de status.
- Estados completos em toda tela: carregando (skeleton), vazio, erro (com ação para tentar de novo) e sucesso.
- Botão de confirmar desabilitado durante o envio (junto com a idempotency key, evita agendamento duplo por clique repetido).
- Mensagens humanas em pt-BR ("Esse horário acabou de ser ocupado, escolha outro" em vez de "Erro 409").
- Datas e moeda formatadas com `Intl` em pt-BR (`R$ 25,00`, "sexta, 12 de dezembro").
- **Identidade visual:** vou enviar depois o CSS, a logo e a paleta do cliente. Até lá:
  - Centralize tudo em **design tokens** (variáveis CSS no `:root` consumidas pelo Tailwind/shadcn: cores, raio, fontes, espaçamentos).
  - Use uma paleta neutra provisória e um placeholder de logo, de modo que trocar a marca depois signifique editar um único arquivo.
  - Não invente uma identidade visual própria.

---

## 8. Qualidade e testes

- Testes unitários obrigatórios para o domínio de preços e planos, incluindo:
  - avulso em novembro = R$ 25; avulso em dezembro = R$ 35;
  - mensalista com crédito em novembro = R$ 0 (consome 1 crédito);
  - mensalista em dezembro = R$ 35, sem consumir crédito;
  - 5º agendamento do mensalista no mês (comportamento conforme a decisão tomada);
  - agendamento feito em novembro para dezembro;
  - virada de mês e de ano no fuso de São Paulo (ex.: 31/12 23h vs. 01/01);
  - cancelamento dentro e fora do prazo (devolve ou não o crédito).
- Teste de integração de **concorrência**: duas requisições simultâneas para o mesmo horário → só uma é criada.
- Teste de **idempotência**: mesma chave repetida → um único agendamento e um único e-mail.
- E2E com Playwright: login por código → agendar → ver em "Meus agendamentos" → cancelar; e o fluxo admin principal.
- ESLint + Prettier, TypeScript strict, sem `any`.
- README com: como rodar localmente (Docker Compose com Postgres), variáveis de ambiente (`.env.example`), como rodar os testes, como fazer deploy.
- Registre decisões importantes em ADRs curtos (`docs/adr/`).

---

## 9. Fora do escopo do MVP (deixar preparado, não implementar)

- Pagamento online (Pix via Mercado Pago, Asaas ou Stripe) com webhooks idempotentes. No MVP o pagamento é presencial e o admin marca a mensalidade como paga.
- Notificações por WhatsApp.
- Múltiplos serviços além do combo atual.
- Múltiplas unidades.

---

## 10. Decisões em aberto (pergunte antes de implementar)

1. Quantos barbeiros atendem hoje? Cada um terá agenda própria?
2. Qual a duração real de um atendimento e o horário de funcionamento?
3. O mensalista que já usou os 4 créditos pode agendar um 5º pagando como avulso (R$ 25)?
4. Existe limite de uso do plano por semana (ex.: no máximo 1 corte por semana)?
5. Em dezembro, o mensalista paga a mensalidade de R$ 85? (Assumi que **não**: o plano fica suspenso e ele paga avulso.)
6. O plano é cobrado no início do mês? O que acontece se o mensalista não pagar até certa data?
7. Prazo de cancelamento e regra de no-show (no-show conta crédito? bloqueia o avulso após X faltas?).
8. Com quanta antecedência o cliente pode agendar (ex.: até 30 dias à frente) e qual a antecedência mínima (ex.: 1h)?
9. Já existe domínio próprio para o site e para o envio de e-mails?
10. Quem terá acesso de admin além do dono? O barbeiro funcionário (se houver) entra como `BARBER`?
11. Por quanto tempo guardar dados de clientes inativos antes de anonimizar? (Sugestão: 24 meses.)
12. Se o admin perder o celular (passkey e TOTP), qual o procedimento de recuperação? (Sugestão: códigos de recuperação impressos, guardados com o dono.)

---

## 11. Forma de trabalho

- Trabalhe em **fases pequenas e entregáveis**, cada uma com testes passando:
  1. Setup do projeto, CI, banco, autenticação.
  2. Domínio de preços e planos (com testes).
  3. Disponibilidade e criação de agendamento (com concorrência e idempotência).
  4. E-mails (outbox + Resend).
  5. Painel admin.
  6. Polimento de UX, PWA, acessibilidade, LGPD.
  7. Deploy na Netlify (produção + deploy previews) e monitoramento.
- Ao fim de cada fase, mostre o que foi feito, como testar e o que vem a seguir.
- Prefira soluções simples. Se algo parecer overengineering para uma barbearia pequena, diga e proponha uma alternativa mais enxuta.

---

## 12. Skills e modelos por etapa

| Etapa | Skill | Modelo |
|---|---|---|
| Fechar requisitos | `mattpocock-skills:grilling`: uma pergunta por vez sobre as decisões em aberto e os casos de borda das regras de preço | Opus (modo plano) |
| Desenho da solução | `superpowers:brainstorming`, depois `superpowers:writing-plans`. O plano diz, por etapa, quem faz o quê | Opus (modo plano) |
| Implementação | `superpowers:test-driven-development`: teste falhando primeiro, depois o código. Use `superpowers:subagent-driven-development` em tarefas independentes | Sonnet |
| Telas | `frontend-design:frontend-design` para tipografia, hierarquia, layout, estados e microinterações, **dentro** da logo e da paleta que eu fornecer (não criar outra identidade visual) | Sonnet |
| Rodar testes | Agente `test-runner` | Haiku |
| Bug | `superpowers:systematic-debugging` antes de propor correção | Sonnet |
| Fim de cada fase | `superpowers:requesting-code-review` (revisor no Opus) e `superpowers:verification-before-completion`: só declarar pronto com testes rodados e saída mostrada | Opus (revisão) / Sonnet |

Ao terminar o plano no Opus, avise para eu sair do modo plano e seguir a implementação no Sonnet.
