# 08. Notificações (e-mail)

Canal único no MVP: **e-mail via Resend**, com templates em **React Email**. WhatsApp automático fica fora do MVP; a interface oferece links `wa.me` para o cliente e o barbeiro conversarem.

## 8.1 Catálogo de e-mails

| `kind` | Para | Gatilho | Assunto | Conteúdo essencial |
|---|---|---|---|---|
| `login_code` | Cliente/admin | Pedir código | "Seu código de acesso" | Código em destaque, validade (10 min), "Se não foi você, ignore este e-mail". **Sem link mágico** |
| `booking_confirmed` | Cliente | Criar atendimento | "Horário marcado: sex, 15/01 às 09:00" | Data, hora, endereço, preço ou crédito, **prazo de cancelamento calculado**, botão "Ver meus horários", anexo `.ics` |
| `booking_cancelled_barber` | Barbeiro do atendimento | Cancelamento **pelo cliente** | "Cancelamento: sex, 15/01 às 09:00 está livre" | Horário liberado, primeiro nome do cliente, link para a agenda do dia. Enviado na hora, para dar tempo de preencher |
| `booking_cancelled` | Cliente | Cancelar (cliente ou admin) | "Horário cancelado: sex, 15/01 às 09:00" | O que foi cancelado, motivo (se foi o admin), crédito devolvido (se plano), botão "Agendar outro horário" |
| `booking_rescheduled` | Cliente | Remarcação pelo admin | "Seu horário mudou para sáb, 16/01 às 10:20" | Antes e depois, preço novo, `.ics` novo |
| `booking_reminder` | Cliente | 24h antes (`reminder_hours_before`) | "Lembrete: amanhã às 09:00" | Data, hora, endereço, "Não vai poder ir? Cancele até {prazo}" (se o prazo já passou: "Fale com a barbearia pelo WhatsApp") |
| `plan_activated` | Cliente | Admin ativa o período | "Seu plano de janeiro está ativo" | Créditos, validade, botão "Agendar horário" |
| `daily_summary` | Admin (e barbeiros) | 07h locais | "Agenda de hoje: 9 horários" | Lista do dia (hora, primeiro nome, plano ou avulso), cancelamentos desde o último resumo, link para o painel |
| `barber_invite` | Novo barbeiro | Convite pelo admin | "Convite para a agenda da {business_name}" | Link de uso único, válido por 48h, para cadastrar passkey e TOTP |
| `admin_new_device` | Admin/barbeiro | Login em dispositivo novo | "Novo acesso ao painel" | Data, hora, navegador e sistema (sem IP completo), "Não foi você? Encerre as sessões e troque a senha" com link para `/admin/seguranca` |
| `admin_security_change` | Admin | Mudança de senha, passkey ou 2FA | "Segurança da conta alterada" | O que mudou e quando |
| `account_deleted` | Cliente | Exclusão concluída | "Sua conta foi excluída" | Confirmação, sem dados além do nome |

Decisão de cota: **sem e-mail para o barbeiro a cada agendamento novo**. Ele vê tudo no painel e recebe o resumo diário. **Cancelamento pelo cliente gera e-mail imediato ao barbeiro**, porque o horário liberado precisa ser preenchido logo (decisão do dono). Isso mantém o envio dentro do plano grátis do Resend.

## 8.2 Regras de conteúdo

- Remetente: `"{business_name}" <agendamento@{dominio}>`; `Reply-To` com o e-mail da barbearia, se houver.
- Toda mensagem tem **versão HTML e versão texto puro**.
- Layout de uma coluna, largura máxima de 600px, logo no topo, cores dos tokens (convertidas para valores fixos, porque e-mail não suporta variáveis CSS).
- Dados do usuário (nome) sempre escapados. React Email faz isso; proibido montar HTML com concatenação de strings.
- Links absolutos para `NEXT_PUBLIC_APP_URL`, **sem tokens** na URL; ações exigem login no app.
- Mínimo de dados pessoais: primeiro nome, data e hora. Nunca telefone nem histórico.
- Datas no fuso `America/Sao_Paulo`, por extenso, com os mesmos utilitários da interface.
- `.ics`: `METHOD:PUBLISH`, `UID` = id do atendimento + domínio, `DTSTART`/`DTEND` em UTC, `SUMMARY` "Barbearia do Rocha", `LOCATION` com o endereço, alarme de 2h antes.
- E-mails transacionais não levam link de descadastro. Os promocionais (fora do MVP) levam `List-Unsubscribe`.

## 8.3 Envio confiável: outbox

```
caso de uso (transação) ──INSERT email_outbox (PENDING, dedupe_key)──▶ commit
job outbox-dispatch (a cada minuto):
  1. SELECT … WHERE status IN ('PENDING','FAILED') AND next_attempt_at <= now()
     ORDER BY next_attempt_at LIMIT 20 FOR UPDATE SKIP LOCKED
  2. verifica a cota do dia (8.4)
  3. renderiza o template e envia pelo Resend com header de idempotência = id do outbox
  4. sucesso → SENT, sent_at, provider_message_id
     falha temporária (5xx, timeout, 429) → FAILED, attempts+1, next_attempt_at = now + backoff
     falha permanente (4xx de validação, e-mail inválido) → DEAD + alerta
  5. backoff: 1, 5, 15, 60, 240 min; depois da 6ª tentativa → DEAD + alerta
```

- **`dedupe_key` único** impede e-mail duplicado na origem: `booking_confirmed:<appointment_id>`, `booking_reminder:<appointment_id>`, `daily_summary:<data>:<user_id>`, `login_code:<verification_id>`.
- **Exceção: `login_code` não espera o job.** O usuário está esperando o código na tela. O caso de uso grava no outbox e tenta enviar **na hora**, fora da transação. Se falhar, o job tenta de novo e a tela diz "Está demorando? Reenvie em 60s".
- Lembretes de atendimento cancelado não saem: o job confere o status do atendimento antes de enviar.
- Falha no envio nunca desfaz o agendamento.
- O `last_error` guarda o código do erro do provedor, nunca o e-mail ou o conteúdo.

## 8.4 Cota do Resend

Plano grátis: **100 e-mails/dia e 3.000/mês**. Limites configuráveis em `settings`:

| Tipo | Teto diário padrão | Prioridade |
|---|---|---|
| `login_code` | 40 (`otp_daily_cap`) | 1 (sem código, ninguém entra) |
| `booking_confirmed`, `booking_cancelled`, `booking_cancelled_barber`, `booking_rescheduled` | Sem teto próprio | 2 |
| `admin_new_device`, `admin_security_change`, `barber_invite` | Sem teto próprio | 2 |
| `booking_reminder`, `plan_activated`, `daily_summary`, `account_deleted` | Usam o que sobrar | 3 |

- Contador diário no Redis (`email:count:YYYY-MM-DD`), zerado à meia-noite local.
- Ao chegar a **80%** da cota diária, alerta ao admin. A partir de **95%**, só envia prioridade 1 e 2; a prioridade 3 fica para o dia seguinte (lembretes vencidos são descartados).
- Estimativa num sábado cheio (com 50 min por atendimento, ~13 horários num dia de 11h): 13 confirmações + 13 lembretes + ~3 cancelamentos × 2 + 1 resumo + ~10 códigos ≈ **43 e-mails**. Folga razoável. Se a média passar de 70/dia por duas semanas, avisar para avaliar o plano pago.

## 8.5 Domínio e entregabilidade

- Domínio verificado no Resend, com **SPF, DKIM e DMARC** no DNS da Netlify (`10-operacao.md` 10.7).
- DMARC: começar com `p=none; rua=mailto:...`, acompanhar por 2 semanas e subir para `p=quarantine`.
- Webhooks do Resend (bounce, complaint) ficam fora do MVP. Se um e-mail voltar (bounce), o `DEAD` gera alerta e o admin corrige o e-mail do cliente.

## 8.6 Desenvolvimento e testes

- Interface `EmailSender` com duas implementações: `ResendEmailSender` (produção e preview) e `FakeEmailSender` (grava em memória ou em arquivo no scratchpad, para testes e para a sessão na nuvem).
- Em preview, só envia para endereços numa lista permitida (`EMAIL_ALLOWLIST`), para nunca mandar e-mail de teste a cliente real.
- `pnpm email:dev` abre a prévia dos templates do React Email.
- Testes: snapshot do texto puro de cada template; teste de que o nome com `<script>` sai escapado; teste de que o `.ics` é válido.
