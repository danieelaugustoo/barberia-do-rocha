# CLAUDE.md

Este arquivo vale para sessões no meu computador e na web (claude.ai/code).
**Como saber onde você está:** se a variável de ambiente `CLAUDE_CODE_REMOTE` for `true`, é uma **sessão na nuvem**; senão, é o **meu computador**. As regras marcadas com "Nuvem" ou "Local" só valem no ambiente indicado.

## Projeto
- **Especificação completa:** `docs/especificacao.md` é o índice; há um arquivo por área em `docs/especificacao/`. Leia o índice e só os arquivos da área em que for mexer. Em caso de dúvida, a especificação manda.
- Sistema de agendamento para barbearia: Next.js (App Router) + TypeScript strict, PostgreSQL, Better Auth, Resend, hospedado na Netlify.
- Fuso `America/Sao_Paulo` na exibição; datas gravadas em UTC.
- Dinheiro sempre em **centavos (inteiro)**. O preço é calculado **no servidor** pela data do atendimento e gravado no agendamento.
- Interface e mensagens em **pt-BR**.
- Identidade visual (logo, paleta, CSS) vem de mim. Use só os design tokens existentes; não invente cores nem estética nova.

## Segurança (prioridade máxima)
O sistema guarda dados pessoais de clientes. Antes de mexer em login, sessão, autorização, dados pessoais, e-mail ou infraestrutura, leia `docs/especificacao/05-autenticacao-e-seguranca.md`. Estas regras não se negociam sem eu aprovar:

- **Simples x seguro:** em conflito, pergunte. Na dúvida, fique com o seguro.
- **Nada de cripto caseira:** hash, geração de código, sessão e 2FA vêm do Better Auth. Confira a documentação atual antes de configurar; não confie na memória.
- **Autorização:**
  - negar por padrão;
  - todo acesso a dados passa pela camada de acesso a dados (`import "server-only"`), checando **papel + dono do recurso**;
  - o middleware não é barreira de segurança;
  - cada Server Action e route handler valida e autoriza por conta própria, como endpoint público.
- **Entrada:**
  - Zod `.strict()` com limite de tamanho em toda entrada;
  - o servidor calcula preço, papel e dono; nunca aceite esses campos do navegador.
- **Saída:**
  - `dangerouslySetInnerHTML` é proibido;
  - erro para o usuário sem stack trace, SQL ou mensagem do banco;
  - dados do usuário sempre escapados nos e-mails.
- **Força bruta:**
  - rate limit no Upstash Redis (nunca em memória) em pedir e verificar código, login admin, agendar e cancelar;
  - 429 com `Retry-After`;
  - espera progressiva, nunca bloqueio permanente;
  - teto diário de códigos de login abaixo da cota do Resend;
  - IP só pelo header confiável da plataforma, nunca `X-Forwarded-For` cru.
- **Dados pessoais (LGPD):**
  - coletar só nome, e-mail e WhatsApp;
  - nunca colocar dado pessoal em log, Sentry, URL, mensagem de commit ou fixture de teste;
  - seeds só com dados falsos;
  - dados de produção nunca em dev, preview ou teste.
- **Segredos:**
  - só em variáveis de ambiente;
  - nunca no repositório, no bundle do cliente (`NEXT_PUBLIC_*` só para o que é público), em log ou no chat.
- **Banco:**
  - o usuário da aplicação não tem DDL;
  - migrations rodam com usuário próprio;
  - a tabela de auditoria é append-only.
- **Dependências:**
  - dependência nova só com justificativa e minha aprovação;
  - Next.js e React sempre na última versão de correção;
  - nunca desative `pnpm audit`, secret scanning ou CodeQL para o CI passar.
- **Nunca enfraqueça um controle** (CSP, rate limit, flags de cookie, 2FA, checagem de dono) para facilitar dev ou teste. Use configuração de teste isolada.
- **Toda mudança em auth, autorização ou dados pessoais:**
  - vem com os testes de segurança da seção 5.13 de `docs/especificacao/05-autenticacao-e-seguranca.md`;
  - passa pela skill `/security-review` antes do push.
- **Vulnerabilidade encontrada fora do escopo:** avise **no topo** da resposta, não na lista do final, com gravidade e onde está. Não corrija sem eu pedir.

## Como trabalhar comigo
- Seja **parceiro de arquitetura**: pesquise, discuta e defenda a melhor solução para este caso. Decisão não trivial: 2 ou 3 alternativas com trade-offs e **uma recomendação**. Tarefa simples: execute direto.
- **Não concorde por concordar**: se minha ideia for pior, discorde e mostre o que eu ganharia. Pesquise antes de afirmar sobre versão de lib ou comportamento que pode ter mudado.
- **Dúvida de requisito: pergunte antes de implementar** (pergunta curta, opções, recomendada primeiro). Resposta curta minha é decisão. Não adivinhe.
- Pense antes de codar (lógica, arquitetura, casos de borda em texto). Escolha o caminho mais simples; sem abstração desnecessária. Meça antes de decidir, com script de leitura nos dados reais, dizendo tamanho da amostra e o que não foi verificado.

## Modelos
- **Opus (ou Fable) só planeja**, no modo plano: sem codar nem experimentar sem eu pedir. No fim do plano, avise para eu aprovar e trocar para o **Sonnet** (Local: o `opusplan` troca sozinho ao sair do modo plano; Nuvem: eu troco no seletor de modelo).
- **Sonnet codifica.** Em problema grave (bug que resiste a duas tentativas, decisão de arquitetura nova no meio da implementação), pare e sugira voltar ao modo plano.
- **Haiku** só nos agentes `test-runner` e `log-reader`.
- Todo plano inclui **"quem faz o quê"** por etapa (Opus, Sonnet, `test-runner`, `log-reader`, `Explore`).

## Skills
- Requisitos: `mattpocock-skills:grilling`. Desenho: `superpowers:brainstorming` → `superpowers:writing-plans`.
- Implementação: `superpowers:test-driven-development`; bug: `superpowers:systematic-debugging`.
- Telas: `frontend-design:frontend-design`, dentro da identidade visual que eu fornecer.
- Fim de fase: `superpowers:requesting-code-review` e `superpowers:verification-before-completion`.
- Segurança: `/security-review` em toda mudança de auth, autorização ou dados pessoais, e antes de cada lançamento.

## Escopo
- **Mexa só no que pedi**, com edição mínima; nunca reescreva arquivo inteiro se bastam algumas linhas. Nada de refatorar, renomear ou "melhorar" fora do escopo.
- Achados de outros assuntos vão numa **lista curta no final**; não corrija sem eu pedir.
- Antes de escrever numa pasta, rode `git status` e liste o conteúdo (não sobrescreva o que eu escrevi).

## Planos, execuções e comandos
- Em plano ou tarefa não trivial, explique em português simples: o problema e cada passo, por quê (e alternativas descartadas), o que muda e o que não muda, arquivos/comandos/testes com resultado, como verificar e reverter, e o que ficou pendente. Termo técnico novo ganha explicação curta. Tarefa pequena: resumo curto.
- **Fim de toda entrega de código:** resumo em tópicos "problema do código original → como ficou". Local: mais o bloco de commit. Nuvem: mais o link do commit no GitHub. Sem bloco de "o que você aprendeu".
- Cada comando que **eu** for rodar vai em **bloco próprio**, com **cada token explicado toda vez** (nunca "igual ao anterior"). Antes: o objetivo. Depois do meu resultado: interprete em linguagem simples. Um conceito por vez; não empilhe `grep | cut | sed`. Nunca imprima segredos.

## Testes, banco e servidores
- **Os testes são seus:** escreva e rode (a execução pelo agente `test-runner`) ao implementar ou corrigir, sem eu pedir, e informe o resultado. Nunca tocam rede externa, celular nem banco de produção; com banco, só o de **dev/teste**.
- Script descartável de teste ou medição e a saída ficam no **scratchpad**, nunca em pasta nova do repositório.
- **Local:** não suba nem reinicie API ou frontend: eu subo; avise quando precisar reiniciar. Banco de dev pelo `docker compose`.
- **Nuvem:** eu não tenho terminal aí, então você pode subir o servidor de dev para testar (inclusive Playwright), **sempre em porta própria e parado ao terminar**. O Docker não roda na nuvem: para o banco de dev, use o PostgreSQL instalado no container (confira com `ls /usr/lib/postgresql`) com dados de teste, ou o branch de dev do Neon se a URL estiver configurada no ambiente. Nunca a URL de produção.
- Segredos (Resend, banco) vêm das variáveis do ambiente. Nunca peça para eu colar chave no chat e nunca grave segredo em arquivo do repositório; mantenha `.env.example` só com nomes.

## Delegação (economia de tokens)
- Rodar testes e ler o resultado: agente `test-runner` (Haiku). Na conversa principal, só teste isolado de saída curta.
- Log ou saída com mais de ~200 linhas: agente `log-reader` (Haiku). Busca ampla no código: `Explore`.
- Haiku só faz trabalho braçal e devolve fatos. Feature, correção e decisão ficam no Sonnet ou Opus; nunca delegue ao Haiku.
- **Sub-agentes rodam no Sonnet** (passe `model: sonnet`). **Exceção:** o revisor de código e as skills que pedem "o modelo mais capaz" rodam no Opus (`model: opus`). De resto, nunca Opus em sub-agente.

## Git
- **Em qualquer ambiente:** nunca `push --force`, nunca reescreva histórico. **Trabalho direto na `main`**, sem branches nem PRs. Mensagem de commit de **uma linha**, no meu estilo (`feat: cartão do aprovado mostra o selo`). **Sem `Co-Authored-By`, sem "Generated with Claude Code", sem link de sessão** em commit, PR ou código.
- **Local:** você **nunca** roda `git add`, `commit`, `push` nem `restore --staged`. Só `status`, `diff`, `log`. No fim, **um bloco por commit** em Bash: `git add <arquivos> && git commit -m "mensagem"`. Reconfira `git status` antes do bloco.
- **Todo commit sai na minha conta, nunca como Claude.** Antes do primeiro commit de cada sessão, confira `git config user.name` e `user.email` e, se não forem os abaixo, ajuste (só no repositório): `git config --local user.name danieelaugustoo` e `git config --local user.email 159260649+danieelaugustoo@users.noreply.github.com` (o e-mail `noreply` do GitHub liga o commit ao meu perfil sem expor meu e-mail; o repositório é público). Vale para autor e committer.
- **Nuvem:** o container é apagado depois de um tempo parado, então você **faz o commit e o push direto na `main`**, adicionando só os arquivos da tarefa (nunca `git add .`). Antes do push: lint, typecheck e testes verdes, porque cada push na `main` publica em produção. Ao fim de cada entrega, mande o link do commit com o resumo.

## Ao compactar o contexto
- **Preserve:** decisões de arquitetura, alternativas descartadas e porquê; arquivos, funções e tabelas alterados e o que mudou; erros e a parte relevante da saída dos testes.
- **Descarte:** explorações sem resultado, saídas já resumidas, conteúdo de arquivo que dá para reler.
