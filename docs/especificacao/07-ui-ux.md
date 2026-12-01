# 07. UI e UX

## 7.1 Quem usa e em que situação

| Persona | Contexto | O que importa |
|---|---|---|
| **Cliente** | Celular, com pressa, muitas vezes pelo link do Instagram ou do WhatsApp. Pouca paciência para cadastro | Agendar em menos de 1 minuto na primeira vez e em menos de 20 segundos nas seguintes; saber o preço antes de confirmar |
| **Barbeiro / admin** | Celular entre um atendimento e outro, mãos ocupadas; às vezes computador no fim do dia | Ver o próximo cliente num relance; encaixe rápido; marcar concluído com 1 toque |

## 7.2 Princípios

1. **Mobile-first**: projetar para 360 px de largura e só depois expandir.
2. **Uma decisão por tela** no fluxo do cliente.
3. **Preço sempre visível antes de confirmar**, com o motivo (plano, dezembro, sem créditos).
4. **Nada de surpresa**: regras de cancelamento ditas antes de confirmar, não depois.
5. **Ação principal no alcance do polegar**: botão principal fixo no rodapé.
6. **Linguagem de barbearia**, não de sistema: "horário", "marcar", "cancelar", nunca "slot", "agendamento criado com sucesso" ou "erro 409".
7. **Estados completos** em toda tela: carregando, vazio, erro, sucesso, sem conexão.

## 7.3 Fluxos

### Primeiro agendamento
```
Landing ──"Agendar horário"──▶ /entrar (e-mail) ──▶ código ──▶ /cadastro (nome, WhatsApp, termos)
   ──▶ /agendar: dia ──▶ horário ──▶ confirmação ──▶ sucesso (agenda, WhatsApp, instalar)
```
Meta: **até 8 toques** e menos de 60s, contando a ida ao e-mail.

### Agendamentos seguintes (sessão de 30 dias ativa)
```
Ícone na tela inicial ──▶ /agendar ──▶ dia ──▶ horário ──▶ confirmar ──▶ sucesso
```
Meta: **4 toques**.

### Horário ocupado no momento de confirmar
A confirmação recebe `SLOT_TAKEN` e a tela volta para os horários do mesmo dia, já atualizados, com o aviso (região `aria-live`): "Esse horário acabou de ser reservado por outra pessoa. Escolha outro." O dia escolhido continua selecionado.

### Cancelar
"Meus agendamentos" → card → "Cancelar" → diálogo de confirmação com a consequência ("Seu crédito do plano volta para você.") → toast "Horário cancelado". Depois do prazo, o botão vira "Falar no WhatsApp" e explica: "O prazo para cancelar pelo app era segunda, 22:00."

### Encaixe (admin)
"Hoje" → botão "+ Encaixe" → buscar cliente (nome ou telefone; "Cliente novo" abre um mini-formulário com nome e WhatsApp) → dia e hora (mostra só horários livres, mas permite horário fora da antecedência mínima) → confirmar. Se o cliente já tiver 2 horários na semana ou 1 no dia, aparece o aviso "Este cliente já tem 2 horários nesta semana. Marcar mesmo assim?" antes de confirmar. Meta: **menos de 30s**.

### Abrir a semana (admin/barbeiro)
"Montar semana" → escolher a semana (padrão: a próxima ainda não aberta) → "Copiar semana anterior" ou montar do zero → ajustar os períodos de cada dia → "Salvar e abrir para clientes". Meta: **menos de 2 minutos** por semana.

## 7.4 Telas do cliente

### Landing `/`
- Topo: logo, nome, botão "Agendar horário" (principal, também fixo no rodapé ao rolar).
- Seções curtas:
  - **Preço**: vigente agora, vindo das regras ("Corte + barba + sobrancelha: R$ 25,00"; em dezembro, o aviso "Dezembro: R$ 35,00 (plano mensalista suspenso)");
  - **Plano mensalista**: "4 atendimentos por mês por R$ 85,00. Fale com a barbearia para assinar.";
  - **Horário de funcionamento** (da tabela);
  - **Endereço** com link "Abrir no mapa";
  - botão "Chamar no WhatsApp".
- Rodapé: links de privacidade e termos.

### Entrar `/entrar`
- **Passo 1:** campo de e-mail, Turnstile invisível, botão "Receber código".
  - Ajuda: "Vamos mandar um código de 6 dígitos para o seu e-mail. Sem senha."
- **Passo 2:** "Digite o código que enviamos para d\*\*\*\*@gmail.com" (e-mail parcialmente mascarado).
  - `OtpInput` de 6 dígitos.
  - "Reenviar código", desabilitado com contagem regressiva de 60s.
  - "Trocar e-mail".
  - "Não chegou? Olhe a caixa de spam ou promoções."
- Erros:
  - código errado: "Código incorreto. Você ainda tem {n} tentativas.";
  - expirado: "Esse código expirou. Peça um novo.";
  - limite: "Muitas tentativas. Tente de novo em {tempo}."

### Cadastro `/cadastro` (só no primeiro acesso)
- Campos: nome, WhatsApp.
- Checkbox obrigatório: "Li e aceito os [termos de uso] e a [política de privacidade]".
- Checkbox opcional e desmarcado: "Quero receber novidades e promoções por e-mail".
- Botão "Continuar".

### Agendar `/agendar`
1. **Topo:** `PlanCard`, se mensalista ("Plano de janeiro: 3 de 4 restantes"). Em dezembro: "Em dezembro o plano não vale. O atendimento custa R$ 35,00." Para todo cliente, uma linha discreta: "Você pode marcar até 2 horários por semana."
2. **`DateStrip`:** próximos `max_advance_days` dias. Cada dia mostra o dia da semana abreviado e o número. Estados:
   - com horário: normal;
   - lotado: "lotado";
   - ainda não aberto pelo barbeiro: "em breve";
   - fechado: esmaecido, com o motivo no rótulo acessível ("domingo", "feriado: Tiradentes");
   - semana em que o cliente já tem 2 horários: esmaecida, com "limite da semana".
   O primeiro dia com horário vem selecionado.
3. **`SlotGrid`:** horários em botões grandes (mínimo de 44×44 px), agrupados em Manhã (antes das 12h), Tarde (12h–18h) e Noite (depois das 18h). Escolher seleciona, sem navegar. Se houver mais de um barbeiro ativo, aparece primeiro o seletor "Com quem?" com a opção "Qualquer um".
4. **`BookingSummaryBar`** (fixa no rodapé, aparece ao escolher o horário): "Sex, 15 jan · 09:00 · R$ 25,00" e o botão "Continuar".
5. **Confirmação** (tela própria ou bottom sheet):
   - serviço, data por extenso, hora, barbeiro, endereço;
   - **preço**, pelo `PriceExplainer`:
     - plano: "Usa 1 crédito do plano (ficam 2 de 4)";
     - sem créditos: "Seus 4 créditos de janeiro já foram usados. Este horário é avulso: R$ 25,00";
     - mês seguinte ainda sem plano: "Por enquanto avulso (R$ 25,00). Vira crédito quando o plano de fevereiro for ativado.";
     - plano em atraso: "O pagamento do plano de janeiro ainda não foi registrado. Este horário é avulso: R$ 25,00. Depois do pagamento, vira crédito.";
   - **prazo calculado**: "Você pode cancelar pelo app até segunda, 22:00." (regra de 01, 1.7);
   - botão "Confirmar horário".
6. **Sucesso** `/agendar/confirmado/[id]`:
   - ícone de check (animação curta, que respeita `prefers-reduced-motion`);
   - "Horário marcado!" e o resumo, com o prazo de cancelamento;
   - "Enviamos a confirmação para o seu e-mail.";
   - botões "Adicionar à agenda" (.ics), "Chamar no WhatsApp" e "Ver meus horários".

### Meus agendamentos `/meus-agendamentos`
- Abas "Próximos" e "Anteriores".
- Card: data, hora, preço ou "Crédito do plano", badge de status (Confirmado, Concluído, Cancelado, Não compareceu), prazo de cancelamento ("Cancele até seg, 22:00"), ações "Adicionar à agenda", "Remarcar" e "Cancelar". Depois do prazo, "Cancelar" vira "Falar no WhatsApp".
- Vazio: "Você não tem horários marcados." com o botão "Agendar horário".

### Perfil `/perfil`
- Dados (nome, WhatsApp; e-mail somente leitura).
- Plano (mês atual e próximo).
- Preferência de e-mails promocionais.
- Privacidade: "Baixar meus dados" e "Excluir minha conta". A exclusão pede o código por e-mail e mostra a consequência.
- "Sair" e "Sair de todos os dispositivos".

## 7.5 Telas do admin

### Faixas de aviso (topo de todas as telas do admin)
Aparecem quando houver o que avisar, cada uma com uma ação:
- feriado ou ponto facultativo nos próximos 14 dias ("Quinta, 27/05 é Corpus Christi: fechado." / "Terça, 09/02 é Carnaval: ponto facultativo, você decide.");
- semana que vem ainda não aberta, a partir de quinta ("A semana de 15/03 ainda não está aberta." → "Montar semana");
- Dia das Mães ou dos Pais na semana seguinte ("Domingo é Dia das Mães. O sábado costuma lotar.");
- mensalidades sem pagamento depois do dia 10 ("3 planos de janeiro sem pagamento." → lista);
- em dezembro: "Feriados de 2028 calculados, confira." → Calendário.

### Hoje `/admin`
- Cabeçalho: data de hoje e contadores (marcados, concluídos, faltas, livres, **a receber hoje**).
- **`AdminDayTimeline`:** lista em ordem de horário, com o **próximo cliente em destaque**: card maior com nome, horário, "Plano" ou "R$ 25,00", alerta de faltas (se houver) e o link do WhatsApp do cliente.
- Ações de cada atendimento, em botões grandes:
  - **"Concluído"** (principal): marca concluído e, se avulso, pago. 1 toque;
  - "Concluído, não pagou" (no menu "Mais"): fica pendente;
  - **"Não veio"**.
- Horários livres aparecem como linhas tracejadas tocáveis, que abrem o encaixe já com aquele horário.
- Botão flutuante "+ Encaixe".
- Atualiza sozinha a cada 60s e ao voltar o foco da janela.

### Montar semana `/admin/semana`
- Seletor de semana (anterior, próxima) e, se houver mais de um barbeiro, de barbeiro.
- Uma linha por dia (segunda a sábado; domingo aparece fechado). Cada dia mostra os períodos como chips "9:00–12:00" e um "+ período" com seletores de hora em passos de 10 min.
- Dias fechados aparecem travados, com o motivo, e o link "Trabalhar neste feriado", que pede o motivo e cria a exceção.
- Dia de aviso (Carnaval) aparece com a etiqueta "ponto facultativo".
- Botão **"Copiar semana anterior"**: preenche a prévia, pulando dias fechados; nada é salvo até "Salvar".
- Prévia "Assim os clientes verão": horários gerados por dia (ex.: "Terça: 9:00, 9:50, 10:40, 14:00...").
- Ao salvar, se algum período removido tiver atendimento confirmado, a tela lista os conflitos e não salva.
- Botão "Salvar e abrir para clientes".

### Agenda `/admin/agenda`
- Desktop: grade semanal (colunas = dias, linhas = horários), com cores por status; dias fechados e bloqueios em cinza hachurado; pendências de pagamento com um marcador.
- Celular: visão de dia com o `DateStrip`.
- Clicar no atendimento abre um painel lateral com detalhes, nota interna e ações (concluído, concluído e não pagou, não veio, recebido, cancelar com motivo, remarcar, corrigir).

### Clientes `/admin/clientes` e ficha
- Busca única (nome, e-mail ou telefone), com debounce de 300ms e mínimo de 2 caracteres. Filtros rápidos: "Mensalistas", "Com pendência", "Com faltas".
- Ficha:
  - dados e link do WhatsApp;
  - badge "Mensalista" ou "Avulso";
  - **plano**: mês atual e próximo, com o status ("Aguardando pagamento: créditos valem até dia 10", "Pago", "Em atraso") e as ações "Ativar mês" e "Marcar como pago". Em dezembro, "Ativar mês" fica desabilitado, com o motivo;
  - **pendências**: avulsos não pagos, com "Recebido" em cada um;
  - histórico;
  - faltas nos últimos 90 dias, com alerta a partir de 2;
  - "Bloquear", que pede motivo e step-up.

### Calendário `/admin/calendario`
- Ano escolhido com a lista de dias fechados (domingos à parte), avisos e lembretes, cada um com a origem ("nacional", "estadual", "municipal", "exceção sua").
- Ações: "Fechar um dia" (data e motivo) e, num feriado, "Trabalhar neste feriado". Fechar um dia com atendimentos confirmados mostra os conflitos.

### Configurações `/admin/configuracoes`
- **Agendamento:** duração, antecedência mínima e máxima, limite por semana e por dia.
- **Cancelamento:** horas antes (5), "mais cedo que" (08:00) e "então até a véspera às" (22:00), com exemplos calculados ao vivo.
- **Plano:** preço, créditos, dia limite do pagamento (10).
- **Faltas:** quantidade e janela do alerta.
- **Notificações:** horário do resumo diário, antecedência do lembrete.
- **Dados da barbearia:** nome, endereço, WhatsApp.
- Cada campo com explicação de uma linha.

### Preços `/admin/precos`
- Tabela de regras com etiqueta, vigência ("Sempre", "Todo dezembro", "20/11/2027 a 22/11/2027"), preço, plano vale (sim/não), prioridade e ativa.
- Prévia: "Simular data" mostra qual regra vale numa data escolhida.
- Editar ou criar pede step-up. Desativar em vez de excluir.

### Equipe `/admin/equipe`
- Lista de barbeiros (hoje só o André). "Convidar barbeiro" (nome e e-mail, com step-up). "Desativar", recusado se houver atendimentos futuros.

### Relatórios, auditoria e segurança
- **Relatórios:** seletor de mês, cartões de números (ver 4.6), incluindo "Recebido", "A receber" e "Mensalidades aguardando", e uma tabela simples de quem deve. Sem gráficos complexos no MVP.
- **Auditoria:** lista filtrável (quem, ação, quando, antes e depois).
- **Segurança:** passkeys cadastradas, 2FA, códigos de recuperação (gerar novos com step-up), sessões ativas com "Encerrar".

## 7.6 Estados e feedback

| Estado | Padrão |
|---|---|
| Carregando página | `Skeleton` no formato do conteúdo final. Nunca spinner de tela cheia |
| Carregando ação | Botão com spinner interno, texto "Confirmando…", desabilitado |
| Vazio | Ilustração simples ou ícone, frase curta e a próxima ação |
| Erro de campo | Texto vermelho embaixo do campo, ícone e `aria-invalid` |
| Erro de ação | Toast com a mensagem do catálogo e, se fizer sentido, "Tentar de novo" |
| Erro de página | `error.tsx` com "Tentar de novo" e o `requestId` |
| Sem conexão | Faixa no topo: "Sem conexão. Algumas ações não vão funcionar." |
| Sucesso | Toast curto (4s) ou tela de sucesso, no caso de agendar |
| Destrutivo | `AlertDialog` com o verbo no botão ("Cancelar horário"), nunca "OK" |

## 7.7 Textos (tom de voz)

- Tratar o cliente por **"você"**, frases curtas, sem jargão técnico.
- Botões com verbo: "Agendar horário", "Confirmar horário", "Receber código". Nunca "Enviar" ou "OK".
- Datas por extenso no resumo ("sexta, 15 de janeiro"); horas `HH:mm`.
- Mensagens de erro dizem **o que fazer**, não só o que deu errado.
- Todos os textos centralizados (`copy.ts`) para eu revisar de uma vez.

## 7.8 Acessibilidade (WCAG 2.2 AA)

| Requisito | Como |
|---|---|
| Contraste | Texto ≥ 4,5:1; texto grande e componentes ≥ 3:1. **Validar a paleta do cliente** quando chegar; se falhar, propor ajuste de tom |
| Foco visível | Contorno de 2px com `--color-focus` e deslocamento de 2px; nunca `outline: none` sem substituto |
| Tamanho de alvo | Mínimo de 44×44 px (acima dos 24 px do critério 2.5.8) |
| Teclado | Tudo operável por teclado; `DateStrip` e `SlotGrid` como `radiogroup` com setas; diálogos prendem o foco e devolvem ao fechar |
| Leitor de tela | `lang="pt-BR"`; labels reais; `aria-live="polite"` para atualizações de horários e toasts; títulos de página únicos ("Agendar horário · Barbearia do Rocha") |
| Formulários | Erros identificados em texto e ligados ao campo; não depender só de cor; `autocomplete` correto (6.4) |
| Movimento | `prefers-reduced-motion` desliga as animações |
| Zoom | Usável a 200% e com largura de 320 px sem rolagem horizontal |
| Autenticação acessível (3.3.8) | O código pode ser colado e preenchido automaticamente; sem quebra-cabeça visual (Turnstile invisível) |
| Tempo | Sem limite de tempo nas telas, exceto a validade do código, que é avisada |

Verificação: axe em todos os testes E2E (zero violações), navegação manual por teclado e teste com VoiceOver/TalkBack antes do lançamento.

## 7.9 Identidade visual e design tokens

A logo, a paleta e o CSS **vêm de mim**. Até lá, use uma paleta neutra provisória (tons de cinza com um acento) e um placeholder de logo. **Não invente identidade.**

Tokens em `src/styles/tokens.css`, consumidos pelo Tailwind e pelo shadcn. Trocar a marca = editar **só** este arquivo e a pasta de logos.

| Token | Uso |
|---|---|
| `--color-bg`, `--color-surface`, `--color-surface-2` | Fundo da página, cards, áreas elevadas |
| `--color-text`, `--color-text-muted` | Texto principal e secundário |
| `--color-primary`, `--color-primary-fg` | Botão principal e o texto sobre ele |
| `--color-accent`, `--color-accent-fg` | Destaques (próximo cliente, plano) |
| `--color-border`, `--color-focus` | Bordas e anel de foco |
| `--color-success`, `--color-warning`, `--color-danger` (+ `-fg`) | Status e mensagens |
| `--status-confirmed`, `--status-completed`, `--status-cancelled`, `--status-noshow` | Badges e agenda |
| `--radius-sm`, `--radius-md`, `--radius-lg` | Bordas arredondadas |
| `--font-sans`, `--font-display` | Texto e títulos |
| `--shadow-sm`, `--shadow-md` | Elevação |

- **Tema escuro:** tokens prontos para claro e escuro (`prefers-color-scheme`). Decidir o padrão quando a paleta chegar (barbearias costumam usar fundo escuro).
- **Tipografia:** base de 16px; escala 14, 16, 18, 20, 24, 30 e 36; altura de linha 1,5 no texto e 1,2 nos títulos.
- **Espaçamento:** escala padrão do Tailwind (múltiplos de 4px); margem lateral de 16px no celular.
- **Breakpoints:** padrão do Tailwind (`sm` 640, `md` 768, `lg` 1024). O painel admin muda de layout em `lg`.
- **frontend-design:** use a skill para hierarquia, ritmo, tipografia, microinterações e estados, **sempre dentro** destes tokens e da marca fornecida.
