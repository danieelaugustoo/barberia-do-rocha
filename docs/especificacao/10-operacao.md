# 10. Operação, deploy e custos

## 10.1 Ambientes

| Ambiente | Onde | Banco | E-mail | Quem acessa |
|---|---|---|---|---|
| Local | Meu computador | Postgres no `docker compose` | `FakeEmailSender` | Eu |
| Nuvem (Claude Code web) | Container temporário | Postgres instalado no container | `FakeEmailSender` | Sessões do Claude |
| Preview | Netlify, branch deploy opcional (para testar algo arriscado antes da `main`) | Branch `preview` do Neon (dados falsos) | Resend só para `EMAIL_ALLOWLIST` | Eu, para testar antes de publicar |
| Produção | Netlify, branch `main` | Branch principal do Neon | Resend | Clientes |

Dados de produção **nunca** saem da produção.

## 10.2 Variáveis de ambiente

Validadas em `src/shared/env.ts`; o `.env.example` traz só os nomes. Segredos ficam nas variáveis da Netlify, **separados por contexto** (os de produção só no contexto `production`).

| Variável | Segredo | Contextos | Uso |
|---|---|---|---|
| `DATABASE_URL` | sim | todos | Conexão *pooled* com o usuário `app_runtime` |
| `DATABASE_MIGRATION_URL` | sim | build | Conexão direta com o usuário `app_migrator` |
| `BETTER_AUTH_SECRET` | sim | todos (diferente por contexto) | Assinatura de sessões |
| `BETTER_AUTH_URL` / `NEXT_PUBLIC_APP_URL` | não | todos | URL base |
| `RESEND_API_KEY` | sim | preview, produção | Chave só de envio, restrita ao domínio |
| `EMAIL_FROM` | não | todos | Remetente |
| `EMAIL_ALLOWLIST` | não | preview | Destinatários permitidos |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | sim | preview, produção | Rate limit e contadores (bancos Redis separados por ambiente) |
| `TURNSTILE_SECRET_KEY` | sim | todos | Validação do CAPTCHA (chave de teste fora de produção) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | não | todos | Widget |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | não | preview, produção | Erros |
| `SENTRY_AUTH_TOKEN` | sim | build | Upload de source maps (não publicar os mapas) |
| `IP_HASH_SECRET` | sim | todos | HMAC do IP na auditoria |

## 10.3 Deploy

- Netlify ligada ao GitHub: **cada push na `main` publica a produção**. Mudança arriscada pode ser testada antes num branch deploy, se eu pedir.
- `netlify.toml`:
  - build com `pnpm build`;
  - headers de segurança (5.10) como segunda camada, além dos definidos no Next;
  - redirect de `www` para o domínio sem `www`;
  - HTTPS forçado.
- O build falha se faltar variável, se uma migration falhar ou se o typecheck falhar.
- **Rollback:** "Publish deploy" de uma versão anterior no painel da Netlify (instantâneo). Funciona porque as migrations são sempre compatíveis com a versão anterior (3.8).

## 10.4 Migrations em produção

- O comando de build roda `pnpm db:migrate` (com `DATABASE_MIGRATION_URL`) antes do `next build`. Em produção, ele aponta para o banco de produção; no preview, para o branch de preview.
- Migration destrutiva (DROP, mudança de tipo) **só** na fase "contract", em commit próprio, depois de confirmar que nenhuma versão no ar usa o campo, e com backup manual imediatamente antes.
- Antes de cada migration em produção: o Neon permite criar um branch do banco no estado atual, como ponto de restauração.

## 10.5 Monitoramento

| O quê | Ferramenta | Alerta |
|---|---|---|
| Erros (servidor e cliente) | Sentry | Erro novo; aumento de 5xx |
| Jobs | Logs + Sentry Cron Monitoring (ou check manual) | Job que não rodou ou falhou |
| Disponibilidade | Monitor externo grátis (ex.: UptimeRobot ou Better Stack) em `/api/health` a cada 5 min | Fora do ar por 2 checagens seguidas |
| Segurança | Eventos de 5.12 | Pico de falha de login, rate limit estourando, login admin novo |
| Cota de e-mail | Contador (8.4) | 80% do dia |
| Créditos da Netlify e limites do Neon | Painéis dos serviços | Alertas de uso nativos ligados |

Alertas vão para o e-mail do admin e o meu. Logs de aplicação com retenção curta (a da Netlify) e sem dados pessoais.

## 10.6 Backups e restauração

- **Neon:** point-in-time restore dentro da janela do plano (confira qual é a do plano em uso).
- **Cópia própria diária:** GitHub Action agendada roda `pg_dump` com o usuário `app_readonly`, criptografa com `age` (chave pública no repositório, privada só com o dono, fora do GitHub) e guarda como artifact por 30 dias. Assim existe backup mesmo se a conta do Neon tiver problema.
- **Teste de restauração** antes do lançamento e a cada 3 meses, documentado em `docs/runbooks/restaurar-backup.md` (tempo que levou, o que deu errado).

## 10.7 Domínio e DNS

1. O dono registra o `.com.br` no Registro.br, no **CPF ou CNPJ dele**, com renovação automática.
2. No Registro.br, troca os servidores DNS para os da **Netlify DNS**.
3. Na Netlify: domínio principal sem `www`, HTTPS automático (Let's Encrypt), HSTS.
4. No DNS da Netlify, os registros que o Resend pedir (SPF, DKIM) e o DMARC (8.5).
5. Conferir: SSL Labs nota A+, e-mail de teste chegando na caixa de entrada do Gmail e do Outlook, DMARC com `pass`.

## 10.8 Runbooks (em `docs/runbooks/`)

| Runbook | Conteúdo |
|---|---|
| `incidente.md` | Plano de resposta (5.12): conter, revogar sessões, rotacionar, investigar, comunicar a ANPD e os titulares, registrar |
| `restaurar-backup.md` | Passo a passo do PITR do Neon e do dump próprio |
| `rotacionar-segredos.md` | Ordem de troca de cada segredo sem derrubar o site |
| `rollback.md` | Voltar um deploy e quando não voltar (migration incompatível) |
| `admin-perdeu-acesso.md` | Recuperação com códigos impressos; último recurso: `pnpm admin:reset` com acesso ao banco, registrado na auditoria |

## 10.9 Custos (plano inicial)

| Item | Custo | Limite que importa |
|---|---|---|
| Domínio `.com.br` | ~R$ 40/ano | — |
| Netlify Free | R$ 0 | 300 créditos/mês |
| Neon Free | R$ 0 | Armazenamento e computação do plano grátis |
| Resend Free | R$ 0 | 100 e-mails/dia, 3.000/mês |
| Upstash Free | R$ 0 | Comandos por dia do plano grátis |
| Turnstile, Sentry (Developer), monitor de uptime | R$ 0 | Cotas dos planos grátis |
| **Total** | **≈ R$ 3,33/mês** | |

Gatilhos para subir de plano: e-mails acima de 70/dia de forma consistente (Resend Pro); créditos da Netlify acima de 80% por dois meses (Personal); banco perto do limite do Neon.

## 10.10 Checklist de lançamento

- [ ] Todas as decisões em aberto respondidas e refletidas na especificação.
- [ ] Domínio, DNS, HTTPS, HSTS; SSL Labs A+; Mozilla Observatory A ou mais.
- [ ] SPF, DKIM e DMARC válidos; e-mails chegando na caixa de entrada.
- [ ] Variáveis de produção conferidas; nenhuma chave de teste em produção (`TURNSTILE_VERIFY_URL`, `TEST_SKIP_PWNED_CHECK`, `EMAIL_DRIVER` diferente de `resend` e a chave `stub` do Turnstile são recusados pelo app em produção).
- [ ] **Verificar no deploy real (a documentação oficial da Netlify não os descreve):** (1) o header `x-nf-client-connection-ip` chega à função e não pode ser forjado pelo cliente; sem ele todos caem num balde de limite compartilhado; (2) os cookies `__Host-` funcionam (Secure, `Path=/`, sem `Domain`); (3) o Turnstile real (script, ação `login`, hostname); (4) o papel `app_migrator` no Neon e `sslmode=verify-full`; (5) a checagem de senha vazada (HIBP) alcança a internet.
- [ ] Criação de funcionário em produção: `ALLOW_STAFF_CREATE` definida só na hora de rodar `pnpm admin:create` e removida depois.
- [ ] Admins (André e desenvolvedor) criados pela linha de comando, com passkey (o André com uma segunda passkey de reserva) e TOTP; códigos de recuperação impressos e entregues ao André.
- [ ] Seed `base` aplicado (preços e configurações conferidos com o André).
- [ ] Calendário do ano conferido pelo André; primeira semana aberta por ele no painel.
- [ ] Backup e restauração testados.
- [ ] Monitoramento e alertas recebidos num teste.
- [ ] `/security-review` completo; ZAP sem achados altos; checklist ASVS preenchido.
- [ ] Política de privacidade e termos publicados (revisados pelo dono).
- [ ] Teste real no celular do dono e de 2 ou 3 clientes de confiança (Android e iPhone).
- [ ] QR code e link para a bio do Instagram e o WhatsApp Business prontos.
