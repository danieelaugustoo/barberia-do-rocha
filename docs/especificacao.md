# Especificação: Barbearia do Rocha

Documento de referência do projeto. Também serve de **prompt inicial**: numa sessão nova, peça *"leia `docs/especificacao.md` e siga"*.

Você é um engenheiro de software sênior full-stack. Vamos construir juntos um sistema web de agendamento para uma barbearia pequena (um dono/barbeiro, talvez mais barbeiros no futuro). Quero um produto **simples, funcional e com padrão de mercado**: código limpo, seguro, testado e fácil de manter por uma pessoa só. **Segurança é o requisito número 1**, porque o sistema guarda dados pessoais de clientes.

## Como ler esta especificação

Cada área tem um arquivo próprio. Leia **este índice inteiro** e depois só os arquivos da área em que for mexer (economia de contexto).

| Arquivo | Conteúdo | Leia quando for mexer em |
|---|---|---|
| [01-regras-de-negocio.md](especificacao/01-regras-de-negocio.md) | Preços, plano mensalista, dezembro, agendamento, cancelamento, no-show, tabela de casos | Qualquer coisa de preço, plano ou agenda |
| [02-arquitetura.md](especificacao/02-arquitetura.md) | Stack, módulos, camadas, estrutura de pastas, padrões transversais | Estrutura do projeto, novas dependências |
| [03-banco-de-dados.md](especificacao/03-banco-de-dados.md) | Tabelas, colunas, constraints, índices, permissões, migrations, seeds | Schema, queries, migrations |
| [04-backend-api.md](especificacao/04-backend-api.md) | Pipeline das rotas, contratos da API, erros, idempotência, casos de uso, jobs | Rotas, casos de uso, jobs |
| [05-autenticacao-e-seguranca.md](especificacao/05-autenticacao-e-seguranca.md) | Login, sessões, rate limit, modelo de ameaças, LGPD, testes de segurança | Login, permissões, dados pessoais, infraestrutura |
| [06-frontend.md](especificacao/06-frontend.md) | Rotas, componentes, dados no cliente, formulários, datas, PWA, performance | Telas e código de interface |
| [07-ui-ux.md](especificacao/07-ui-ux.md) | Fluxos, especificação de cada tela, textos, estados, acessibilidade, design tokens | Telas, textos, visual |
| [08-notificacoes.md](especificacao/08-notificacoes.md) | E-mails, gatilhos, conteúdo, outbox, cota do Resend | E-mails e lembretes |
| [09-qualidade-e-testes.md](especificacao/09-qualidade-e-testes.md) | Pirâmide de testes, casos obrigatórios, CI, definição de pronto | Testes e CI |
| [10-operacao.md](especificacao/10-operacao.md) | Ambientes, variáveis, deploy, migrations em produção, monitoramento, backups, runbooks, custos, lançamento | Deploy e produção |

Decisões importantes viram ADRs curtos em `docs/adr/` (formato: contexto, decisão, alternativas descartadas, consequências).

## Antes de escrever qualquer código
1. Leia este índice e o `01-regras-de-negocio.md`.
2. Use a skill de **grilling** para me pressionar nas "Decisões em aberto" abaixo e em qualquer outra lacuna.
3. Proponha o plano de implementação em fases (ver "Forma de trabalho") e espere minha aprovação.

## Resumo do produto

**Serviço único:** corte + barba + sobrancelha.

| Tipo de cliente | Como funciona | Preço |
|---|---|---|
| Avulso (padrão) | Agenda e paga por atendimento, na barbearia | R$ 25,00 (R$ 35,00 em dezembro) |
| Mensalista | Plano mensal com 4 atendimentos no mês | R$ 85,00/mês. **Não existe em dezembro** |

**Quem usa:**
- **Cliente:** agenda pelo celular, sem senha, em poucos toques.
- **Barbeiro (`BARBER`):** vê e opera a agenda.
- **Admin (`ADMIN`):** dono da barbearia. Faz tudo: agenda, clientes, planos, preços, horários, relatórios.

**MVP inclui:** login por código no e-mail; agendamento e cancelamento; plano mensalista com créditos; painel admin; e-mails (código, confirmação, lembrete, cancelamento, resumo diário); PWA instalável; LGPD (exportar e excluir dados).

**Fora do MVP (deixar preparado, não implementar):** pagamento online (Pix via Mercado Pago, Asaas ou Stripe, com webhooks idempotentes); WhatsApp automático; múltiplos serviços; múltiplas unidades; programa de fidelidade. No MVP, o pagamento é presencial e o admin marca a mensalidade como paga.

## Decisões em aberto (pergunte antes de implementar)
Para cada pergunta, a especificação já traz uma **sugestão padrão**. Siga a sugestão só se eu confirmar.

1. Quantos barbeiros atendem hoje? Cada um tem agenda própria? *(Padrão: 1 barbeiro, modelo de dados pronto para vários.)*
2. Duração real do atendimento e horário de funcionamento? *(Padrão: 40 min; ter a sex 9h–12h e 13h–20h; sáb 8h–18h; dom e seg fechado.)*
3. Mensalista que já usou os 4 créditos pode agendar um 5º como avulso? *(Padrão: sim, pagando o preço avulso.)*
4. Limite de uso do plano por semana? *(Padrão: sem limite semanal; máximo de 1 atendimento por dia por cliente.)*
5. Em dezembro o mensalista paga os R$ 85? *(Padrão: não. O plano fica suspenso e ele paga avulso, R$ 35.)*
6. Como é cobrado o plano, e os créditos valem antes do pagamento? *(Padrão: pagamento presencial; os créditos só valem depois que o admin marca o mês como pago.)*
7. Prazo de cancelamento e regra de no-show? *(Padrão: cancelar até 2h antes; no-show consome o crédito; sem bloqueio automático, o admin vê o histórico e decide.)*
8. Antecedência máxima e mínima para agendar? *(Padrão: até 30 dias à frente, no mínimo 60 min antes.)*
9. Já existe domínio próprio? *(Padrão: `.com.br` no Registro.br, no CPF ou CNPJ do dono, DNS na Netlify.)*
10. Quem terá acesso de admin além do dono? *(Padrão: só o dono; um funcionário entraria como `BARBER`.)*
11. Por quanto tempo guardar dados de cliente inativo? *(Padrão: anonimizar depois de 24 meses sem agendamento.)*
12. Se o admin perder o celular (passkey e TOTP), como recupera o acesso? *(Padrão: códigos de recuperação impressos, guardados com o dono.)*
13. Mensalista que agenda para o mês seguinte antes de pagar esse mês? *(Padrão: o agendamento entra como avulso; quando o admin ativa o mês, pode converter para crédito com um botão.)*
14. Atendimento confirmado que ninguém marcou no fim do dia? *(Padrão: um job marca como concluído às 23h59; o admin pode corrigir para no-show em até 7 dias.)*

## Forma de trabalho

Fases pequenas e entregáveis. Cada fase só termina com a **definição de pronto** de `09-qualidade-e-testes.md` cumprida.

| Fase | Entrega | Critério de aceite |
|---|---|---|
| 0. Fundação | Projeto Next.js, TypeScript strict, lint, CI, Postgres local, `env.ts`, headers de segurança, ADRs 001–007 | CI verde; `pnpm dev` sobe; headers presentes |
| 1. Banco + domínio | Schema e migrations; domínio de preços, planos e disponibilidade em funções puras | 100% de cobertura no domínio; toda a tabela de casos de `01` passa |
| 2. Autenticação | Login do cliente por código, cadastro, sessões, rate limit, Turnstile; admin com passkey/TOTP | Testes de segurança de auth da seção 5.13 passando |
| 3. Agendamento | Disponibilidade, criar e cancelar (idempotente, concorrência), meus agendamentos | Testes de concorrência e idempotência passando; E2E do fluxo do cliente |
| 4. Notificações | Outbox, Resend, confirmação, cancelamento, lembrete, resumo diário | E-mail único por evento mesmo com retry; cota respeitada |
| 5. Painel admin | Hoje, agenda, encaixe, clientes, planos, configurações, preços, relatórios, auditoria | E2E do fluxo admin; auditoria gravada em toda ação |
| 6. Polimento | PWA, acessibilidade, LGPD (exportar/excluir), páginas legais, performance | axe sem violações; Lighthouse dentro do orçamento |
| 7. Lançamento | Deploy de produção, domínio, DNS, monitoramento, backups | Checklist de lançamento de `10-operacao.md` completo |

Ao fim de cada fase, mostre o que foi feito, como testar e o que vem a seguir. Prefira soluções simples: se algo parecer overengineering para uma barbearia pequena, diga e proponha uma alternativa mais enxuta.

## Skills e modelos por etapa

| Etapa | Skill | Modelo |
|---|---|---|
| Fechar requisitos | `mattpocock-skills:grilling` | Opus (modo plano) |
| Desenho da solução | `superpowers:brainstorming`, depois `superpowers:writing-plans`. O plano diz, por etapa, quem faz o quê | Opus (modo plano) |
| Implementação | `superpowers:test-driven-development`; `superpowers:subagent-driven-development` em tarefas independentes | Sonnet |
| Telas | `frontend-design:frontend-design`, **dentro** da logo e da paleta que eu fornecer | Sonnet |
| Rodar testes | Agente `test-runner` | Haiku |
| Bug | `superpowers:systematic-debugging` antes de propor correção | Sonnet |
| Segurança | `/security-review` em toda mudança de auth, autorização ou dados pessoais | Opus |
| Fim de cada fase | `superpowers:requesting-code-review` (revisor no Opus) e `superpowers:verification-before-completion` | Opus / Sonnet |

Ao terminar o plano no Opus, avise para eu sair do modo plano e seguir a implementação no Sonnet.
