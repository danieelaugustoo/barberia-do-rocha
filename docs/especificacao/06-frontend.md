# 06. Frontend

Como cada tela se comporta e o que mostra está em `07-ui-ux.md`. Este arquivo trata de **como o código do frontend é organizado**.

## 6.1 Rotas (App Router)

| Rota | Grupo | Render | Acesso | Tela (ver 07) |
|---|---|---|---|---|
| `/` | (public) | Dinâmico (CSP com nonce, ADR-001); dados de preço e horário com cache de 1h | Todos | Landing |
| `/entrar` | (public) | Cliente | Visitante | Login: e-mail → código |
| `/privacidade`, `/termos` | (public) | Estático | Todos | Páginas legais |
| `/cadastro` | (cliente) | Dinâmico | Logado, perfil incompleto | Completar cadastro |
| `/agendar` | (cliente) | Dinâmico + client components | Cliente com perfil completo | Fluxo de agendamento |
| `/agendar/confirmado/[id]` | (cliente) | Dinâmico | Dono | Sucesso |
| `/meus-agendamentos` | (cliente) | Dinâmico | Cliente | Próximos e histórico |
| `/perfil` | (cliente) | Dinâmico | Cliente | Dados, plano, privacidade, sair |
| `/admin/entrar` | admin | Cliente | Visitante | Login admin |
| `/admin` | admin | Dinâmico | Barbeiro/admin | Hoje |
| `/admin/agenda` | admin | Dinâmico + client | Barbeiro/admin | Semana |
| `/admin/clientes`, `/admin/clientes/[id]` | admin | Dinâmico | Barbeiro/admin | Clientes e ficha |
| `/admin/semana` | admin | Dinâmico + client | Barbeiro (a própria)/admin | Montar semana |
| `/admin/calendario` | admin | Dinâmico | Barbeiro (leitura)/admin | Feriados e exceções |
| `/admin/equipe` | admin | Dinâmico | Admin | Barbeiros |
| `/admin/configuracoes` | admin | Dinâmico | Admin | Regras de agendamento, cancelamento, plano, faltas |
| `/admin/precos` | admin | Dinâmico | Admin | Regras de preço |
| `/admin/relatorios` | admin | Dinâmico | Admin | Mês |
| `/admin/auditoria` | admin | Dinâmico | Admin | Log |
| `/admin/seguranca` | admin | Dinâmico | Barbeiro/admin | Passkeys, 2FA, sessões |

- Cada layout de grupo (`(cliente)/layout.tsx`, `admin/layout.tsx`) verifica a sessão **no servidor** e redireciona. Isso é **experiência do usuário**; a proteção real está na camada de dados (05, 5.7).
- O middleware (no Next 16, `src/proxy.ts`) só faz redirecionamentos rápidos e aplica headers e nonce. Nunca decide sozinho se alguém tem acesso.
- Toda página autenticada: `dynamic = "force-dynamic"` e `Cache-Control: no-store`. **Nunca** cachear HTML ou dados de usuário (nem no CDN, nem no service worker).
- `robots.ts`: indexa só `/`, `/privacidade` e `/termos`. `/admin` e as áreas de cliente com `noindex`.
- URLs em português; ids só em UUID.

## 6.2 Server e Client Components

- **Padrão: Server Component.** Busca dados chamando `application` com a sessão e passa para os filhos só o necessário (nunca o objeto inteiro do banco).
- **Client Component** só quando há interatividade: seletor de data e horário, formulários, diálogos, agenda do admin.
- Dados que vão para o cliente passam por um **DTO** explícito (ex.: `AppointmentForClientDTO`). Nada de vazar `admin_note`, `created_by` ou campos internos.
- `import "server-only"` em todo arquivo que toca o banco, as sessões ou os segredos. `import "client-only"` nos hooks de navegador.
- Variáveis `NEXT_PUBLIC_*` permitidas: `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_SENTRY_DSN`, `NEXT_PUBLIC_APP_URL`. Nenhuma outra sem aprovação.

## 6.3 Dados no cliente

- **TanStack Query** nas telas interativas, com chaves padronizadas: `["availability", date, barberId]`, `["me"]`, `["my-appointments", scope]`, `["admin-agenda", from, to]`, `["admin-schedule", barberId, week]`.
- Disponibilidade: `staleTime` de 30s e refetch ao voltar o foco da janela (o horário pode ter sido ocupado).
- **Mutações:**
  - `fetch` por um cliente HTTP único (`src/shared/http/client.ts`) que adiciona `Idempotency-Key`, `Content-Type` e trata Problem Details;
  - botão desabilitado durante o envio;
  - **sem atualização otimista** em agendamento e cancelamento (o servidor é a fonte da verdade); depois do sucesso, invalidar as queries e chamar `router.refresh()`.
- **A `Idempotency-Key` nasce quando a tela de confirmação abre** e é reutilizada em todas as tentativas daquela confirmação. Uma confirmação nova gera chave nova.
- Erros pelo `code` do Problem Details:
  - `SLOT_TAKEN` → volta para a lista de horários, atualizada;
  - `UNAUTHENTICATED` → `/entrar?next=...`, com `next` validado (só caminhos internos, contra open redirect);
  - `RATE_LIMITED` → mostra o tempo de espera;
  - demais → mensagem do catálogo.
- Sem Redux, Zustand ou contexto global de dados. Estado de interface local (`useState`); o estado do fluxo de agendamento fica na **URL** (`/agendar?data=2027-01-15&hora=2027-01-15T12:00:00Z`), para o botão voltar e o recarregar funcionarem.

## 6.4 Formulários

- **React Hook Form + Zod**, com o mesmo schema do servidor importado de `modules/*/application/schemas.ts` (o schema não pode importar nada `server-only`).
- Validação ao sair do campo e no envio; mensagens em pt-BR embaixo do campo, ligadas por `aria-describedby`.
- Erros de campo vindos do servidor (`VALIDATION_FAILED`) são mapeados de volta para os campos.
- Atributos corretos em cada campo:

| Campo | Atributos |
|---|---|
| E-mail | `type="email"`, `autocomplete="email"`, `inputmode="email"`, `autocapitalize="off"`, `spellcheck="false"` |
| Código | `inputmode="numeric"`, `autocomplete="one-time-code"`, `pattern="[0-9]*"`, `maxlength="6"`; aceita colar; envia sozinho ao completar 6 dígitos |
| Nome | `autocomplete="name"`, `autocapitalize="words"`, máximo de 80 caracteres |
| WhatsApp | `type="tel"`, `autocomplete="tel-national"`, máscara `(11) 91234-5678`, convertido para E.164 (`+5511912345678`) |

- **Fonte de 16px ou mais em todo campo**: abaixo disso, o iOS dá zoom ao focar.

## 6.5 Datas, moeda e textos

- Utilitários únicos em `src/shared/time` e `src/shared/money`:
  - `formatDateLong(utc)` → "sexta, 15 de janeiro";
  - `formatTime(utc)` → "09:00";
  - `formatBRL(cents)` → "R$ 25,00".
- **Sempre no fuso `America/Sao_Paulo`**, mesmo se o celular estiver em outro fuso. Nunca use `new Date().getHours()` ou o fuso do navegador para regra ou exibição.
- O servidor manda UTC e o rótulo local pronto (`label`), para evitar divergência entre servidor e navegador.
- Todos os textos da interface em pt-BR, centralizados por tela (`copy.ts` ao lado do componente) para facilitar a revisão de tom. Não é necessário i18n no MVP.

## 6.6 Componentes

- **shadcn/ui** como base, em `src/components/ui`. Só o que for usado: Button, Input, Label, Dialog, AlertDialog, Sheet, Toast (Sonner), Tabs, Badge, Card, Skeleton, Calendar (só no admin), DropdownMenu, Form.
- Componentes do app em `src/components/` ou dentro da pasta da rota, quando usados só ali.

| Componente | Responsabilidade |
|---|---|
| `DateStrip` | Faixa horizontal de dias (radiogroup com navegação por setas) |
| `SlotGrid` | Horários agrupados em Manhã, Tarde e Noite (radiogroup) |
| `BookingSummaryBar` | Barra fixa no rodapé com o resumo e o botão principal |
| `PriceExplainer` | Preço ou crédito, com o motivo (`reason`) |
| `PlanCard` | Créditos do mês ("3 de 4 restantes") e status do pagamento |
| `WeekScheduleEditor` | Períodos por dia, "Copiar semana anterior", prévia dos horários, dias fechados travados |
| `AdminBanners` | Faixas de aviso do admin (feriados, semana não aberta, datas comemorativas, planos em atraso) |
| `CancelDeadline` | Texto do prazo calculado ("Cancele até seg, 22:00") |
| `AppointmentCard` | Data, hora, status, ações |
| `OtpInput` | 6 dígitos, acessível, aceita colar |
| `EmptyState`, `ErrorState`, `PageSkeleton` | Estados padronizados |
| `StepUpDialog` | Reautenticação do admin |
| `AdminDayTimeline` | Lista do dia com o próximo cliente em destaque |

- Ícones: `lucide-react`, importados um por um.
- **Proibido** `dangerouslySetInnerHTML`, com regra de lint.

## 6.7 PWA

- `app/manifest.ts`: `name`, `short_name`, `start_url: "/agendar"`, `display: "standalone"`, `theme_color` e `background_color` vindos dos tokens, ícones 192, 512 e maskable 512, `lang: "pt-BR"`.
- Ícone Apple (`apple-icon.png` 180×180) e `appleWebApp` nos metadados.
- **Service worker mínimo:** só a página offline ("Sem conexão. Tente de novo quando a internet voltar."). **Nunca cachear** respostas de `/api`, páginas autenticadas ou HTML com dados pessoais.
- Na tela de sucesso, uma dica discreta de "Adicionar à tela inicial" (uma vez por dispositivo, guardada em `localStorage`, envolta em try/catch).

## 6.8 Performance (orçamento)

Medido em celular médio com 4G (Lighthouse mobile e Web Vitals reais via Sentry).

| Métrica | Meta |
|---|---|
| LCP | < 2,5 s |
| INP | < 200 ms |
| CLS | < 0,1 |
| JS da primeira carga em `/agendar` | < 170 KB gzip |
| Lighthouse Performance (mobile) | ≥ 90 |
| Lighthouse Accessibility | 100 |

Como chegar lá:
- `next/font` com fonte auto-hospedada, no máximo 2 famílias, `display: swap`;
- `next/image` para a logo e as imagens, com `width`/`height` definidos;
- nada de bibliotecas pesadas de calendário no lado do cliente (o `DateStrip` é próprio);
- `date-fns` importado por função;
- Sentry com `tracesSampleRate` baixo (0,1) e sem replay de sessão.

## 6.9 Tratamento de erros na interface

- `error.tsx` por grupo de rotas: mensagem amigável, botão "Tentar de novo" e `requestId` pequeno para suporte.
- `not-found.tsx`: link para o início.
- `global-error.tsx`: último recurso, sem dados internos.
- Sentry no cliente com `sendDefaultPii: false` e `beforeSend` removendo e-mail, telefone e query strings.
