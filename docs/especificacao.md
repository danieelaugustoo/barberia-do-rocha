# Especificação: Barbearia do Rocha

Documento de referência do projeto. Também serve de **prompt inicial**: numa sessão nova, peça *"leia `docs/especificacao.md` e siga"*.

Você é um engenheiro de software sênior full-stack. Vamos construir juntos um sistema web de agendamento para uma barbearia pequena (um dono/barbeiro, talvez mais barbeiros no futuro). Quero um produto **simples, funcional e com padrão de mercado**: código limpo, seguro, testado e fácil de manter por uma pessoa só. **Segurança é o requisito número 1**, porque o sistema guarda dados pessoais de clientes.

## Como ler esta especificação

Cada área tem um arquivo próprio. Leia **este índice inteiro** e depois só os arquivos da área em que for mexer (economia de contexto).

| Arquivo | Conteúdo | Leia quando for mexer em |
|---|---|---|
| [01-regras-de-negocio.md](especificacao/01-regras-de-negocio.md) | Preços, plano mensalista, dezembro, agenda da semana, feriados, limites, cancelamento, pagamentos, tabela de casos | Qualquer coisa de preço, plano, agenda ou calendário |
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
2. As decisões de produto já foram fechadas com o dono (ver "Decisões tomadas"). Se encontrar uma lacuna nova, use a skill de **grilling** antes de assumir qualquer coisa.
3. Proponha o plano de implementação em fases (ver "Forma de trabalho") e espere minha aprovação.

## Resumo do produto

**Serviço único:** corte + barba + sobrancelha.

| Tipo de cliente | Como funciona | Preço |
|---|---|---|
| Avulso (padrão) | Agenda e paga por atendimento, na barbearia | R$ 25,00 (R$ 35,00 em dezembro) |
| Mensalista | Plano mensal com 4 atendimentos no mês | R$ 85,00/mês. **Não existe em dezembro** |

**Quem usa:**
- **Cliente:** agenda pelo celular, sem senha, em poucos toques.
- **Barbeiro (`BARBER`):** vê e opera a própria agenda (hoje ninguém; preparado para um funcionário).
- **Admin (`ADMIN`):** o André Rocha, dono e barbeiro, e o desenvolvedor. Fazem tudo: montar a semana, agenda, clientes, planos, pagamentos, preços, relatórios.

**MVP inclui:** login por código no e-mail; agendamento e cancelamento; plano mensalista com créditos; painel admin; e-mails (código, confirmação, lembrete, cancelamento, resumo diário); PWA instalável; LGPD (exportar e excluir dados).

**Fora do MVP (deixar preparado, não implementar):** pagamento online (Pix via Mercado Pago, Asaas ou Stripe, com webhooks idempotentes); WhatsApp automático; múltiplos serviços; múltiplas unidades; programa de fidelidade. No MVP, o pagamento é presencial e o admin marca a mensalidade como paga.

## Decisões tomadas (grilling com o dono, dez/2026)

| Tema | Decisão | Detalhe em |
|---|---|---|
| Barbeiros | Só o André Rocha. Ele pode convidar um funcionário pelo painel (papel `BARBER`, agenda própria; o cliente passa a escolher "Com quem?") | 05, 07 |
| Serviço | Único: corte + barba + sobrancelha, **50 min**. Preços editáveis pelo André | 01 1.2 |
| Agenda | O André **abre a semana**: períodos por dia, divididos em horários de 50 min, com "Copiar semana anterior". Sem grade fixa | 01 1.4 |
| Dias fechados | Domingos e feriados de **São Paulo capital** bloqueados automaticamente (fixos, móveis pela Páscoa, estadual e municipais); Carnaval e véspera de Natal/Ano Novo só avisam; o André fecha ou reabre qualquer dia; revisão anual em dezembro | 01 1.9 |
| Janela | De **30 dias** à frente até **120 min** antes | 01 1.5 |
| Limites por cliente | **2 por semana** (seg–dom, avulso ou mensalista, soma entre meses; o 3º é bloqueado) e 1 por dia | 01 1.6 |
| Cancelamento | Pelo app até **5h antes**; se cair antes das 8h, vale até **22h da véspera**. O André recebe e-mail a cada cancelamento | 01 1.7 |
| Plano | Mês do calendário, pago no começo do mês, por fora. Créditos valem ao ativar; sem "Pago" até o **dia 10**, os créditos futuros viram avulso até o pagamento. Dezembro não tem plano. 5º corte é avulso | 01 1.3 |
| Mês seguinte antes da ativação | Entra como avulso e vira crédito sozinho quando o André ativar o mês | 01 1.3 |
| Falta sem avisar | Consome o crédito do mensalista. Do avulso, só registro e alerta a partir de 2 faltas em 90 dias | 01 1.8 |
| Pagamentos | Só registro: mensalidade (aguardando/pago) e avulso ("Concluído" = pago; "Concluído, não pagou" = pendente) | 01 1.8 |
| Fechamento do dia | Job às 23h59 marca concluído e pago; correção em até 7 dias | 04 4.7 |
| Admins | O André e o desenvolvedor, os dois com passkey + TOTP e auditoria. Criar admin só por linha de comando | 05 5.3 |
| Perda de acesso | Códigos de recuperação impressos; em último caso, o desenvolvedor restaura com registro | 10 10.8 |
| Retenção | Anonimizar clientes sem agendamento há **12 meses** | 03 3.10 |
| **Pendente** | **Domínio** (o dono ainda vai decidir). Não bloqueia até a fase 4 (e-mails) | 10 10.7 |

## Forma de trabalho

Fases pequenas e entregáveis. Cada fase só termina com a **definição de pronto** de `09-qualidade-e-testes.md` cumprida.

| Fase | Entrega | Critério de aceite |
|---|---|---|
| 0. Fundação | Projeto Next.js, TypeScript strict, lint, CI, Postgres local, `env.ts`, headers de segurança, ADRs 001–007 | CI verde; `pnpm dev` sobe; headers presentes |
| 1. Banco + domínio | Schema e migrations; domínio de preços, planos, calendário, prazos e disponibilidade em funções puras | 100% de cobertura no domínio; toda a tabela de casos de `01` (1.10) passa |
| 2. Autenticação | Login do cliente por código, cadastro, sessões, rate limit, Turnstile; admin com passkey/TOTP | Testes de segurança de auth da seção 5.13 passando |
| 3. Agendamento | Disponibilidade, criar e cancelar (idempotente, concorrência), meus agendamentos | Testes de concorrência e idempotência passando; E2E do fluxo do cliente |
| 4. Notificações | Outbox, Resend, confirmação, cancelamento, lembrete, resumo diário | E-mail único por evento mesmo com retry; cota respeitada |
| 5. Painel admin | Montar semana, Hoje, agenda, encaixe, pagamentos, clientes, planos, calendário, configurações, preços, equipe, relatórios, auditoria | E2E do fluxo admin; auditoria gravada em toda ação |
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
