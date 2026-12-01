# 09. Qualidade e testes

## 9.1 Pirâmide

| Nível | Ferramenta | O que cobre | Banco | Meta |
|---|---|---|---|---|
| Unitário | Vitest | `domain/` (preço, plano, disponibilidade, ciclo de vida), utilitários de data e moeda, schemas Zod | Não | **100% de linhas e branches em `domain/`** |
| Integração | Vitest + Postgres real | Casos de uso, repositórios, constraints, concorrência, idempotência, autorização, rate limit (adaptador fake), outbox | Postgres de teste | Todo caso de uso e toda linha da matriz de permissões |
| E2E | Playwright + axe | Fluxos completos pelo navegador, em celular (Pixel 7, iPhone 14) e desktop | Postgres de teste com seed | Fluxos críticos de 9.3 |
| Segurança | Testes de 5.13 + OWASP ZAP baseline | Autorização, auth, headers, varredura | Preview | Zero achados altos |

Cobertura geral mínima de 80% (relatório no CI). A cobertura é consequência, não objetivo: um teste que não verifica nada não conta.

## 9.2 Infraestrutura de testes

- **Relógio congelado:** todo teste que depende de data injeta `Clock` com data fixa. Casos de dezembro e virada de ano sem depender do dia em que o teste roda.
- **Banco:**
  - local: Postgres do `docker compose`;
  - na nuvem: Postgres instalado no container;
  - no CI: `services: postgres` do GitHub Actions.
  - Banco criado do zero pelas migrations no início da suíte; cada teste roda dentro de uma transação desfeita no fim, ou com `TRUNCATE` entre arquivos, para os testes de concorrência que precisam de conexões separadas.
- **Fábricas** em `tests/fixtures` (`makeClient()`, `makeAppointment()`) com dados falsos (`@example.com`, telefones fictícios). **Nunca** dados reais.
- **Externos simulados:**
  - `FakeEmailSender`;
  - adaptador de rate limit em memória, **só no ambiente de teste** e com a mesma interface;
  - Turnstile com as **chaves de teste oficiais da Cloudflare** (sempre passa ou sempre falha);
  - nenhum teste toca a rede externa.
- **Login nos E2E:** helper que pede o código e o lê do `FakeEmailSender`, exercitando o fluxo real. Para o admin, uma passkey virtual (Chrome DevTools Protocol) ou TOTP com segredo de teste.

## 9.3 Casos obrigatórios

### Domínio (unitário)
- Os 39 casos da tabela 1.10, um teste por linha (`it.each`).
- Disponibilidade: as bordas de 1.5 (almoço, fim de período, bloqueio parcial, antecedência exata, fuso).
- Calendário: `holidaysForYear` de 2026 a 2035 contra uma tabela de referência (Páscoa, Carnaval, Sexta-feira Santa, Corpus Christi, Dia das Mães e dos Pais), mais todas as datas fixas de 1.9.
- Prazo de cancelamento: a tabela de exemplos de 1.7, mais as bordas de 07:59, 08:00 e virada de mês.

### Integração
- **Concorrência:**
  - 10 requisições simultâneas para o mesmo horário → exatamente 1 criada, 9 `SLOT_TAKEN`;
  - 2 simultâneas pelo último crédito → 1 PLAN_CREDIT e 1 SINGLE; `credits_used` nunca passa do total.
- **Idempotência:**
  - mesma chave e mesmo corpo 2x → 1 atendimento, 1 outbox, segunda resposta com `Idempotent-Replayed`;
  - mesma chave e corpo diferente → 422;
  - 2 simultâneas com a mesma chave → 1 atendimento.
- **Outbox:** retry com backoff; `DEAD` depois de 6 falhas; lembrete de atendimento cancelado não sai; `dedupe_key` impede duplicata; teto de cota respeita a prioridade.
- **Permissões:** cada linha da matriz de 5.7, para cada papel (permitido e negado). Recurso de outro usuário → 404.
- **Banco:** `app_runtime` não consegue `UPDATE`/`DELETE` em `audit_log` nem DDL.
- **Segurança de auth:** todos os itens de 5.13.
- **LGPD:** a exportação traz todos os dados do titular e nada de outro; a anonimização remove os dados pessoais e mantém os relatórios.

### E2E (Playwright)
1. Primeiro acesso: landing → código → cadastro → agendar → sucesso → e-mail capturado.
2. Cliente recorrente: agendar com crédito do plano → card mostra "2 de 4"; o 3º horário na mesma semana é recusado com a mensagem do limite.
3. Horário tomado no meio do fluxo (outro contexto do navegador reserva antes) → aviso e lista atualizada.
4. Cancelar dentro e fora do prazo.
5. Dezembro (relógio congelado no servidor de teste): preço R$ 35 e aviso do plano.
6. Admin: login com passkey virtual → montar a semana com "Copiar semana anterior" → o cliente vê os horários → Hoje → "Concluído" (pago) → "Concluído, não pagou" → "Recebido" na ficha → não veio → encaixe de cliente novo com aviso de limite.
6b. Admin: ativar o plano de fevereiro converte para crédito o horário que o cliente já tinha marcado; tentar ativar dezembro é recusado.
7. Admin: mudar preço exige step-up; a auditoria registra.
8. Acessibilidade: `axe` sem violações em todas as telas acima, em tema claro e escuro.
9. Teclado: agendar do começo ao fim só com teclado.

## 9.4 Padrões de código

- TypeScript `strict`, sem `any` (lint com erro) e sem `@ts-ignore` (só `@ts-expect-error` com comentário).
- ESLint (configuração do Next + `typescript-eslint` estrita + `jsx-a11y` + regras de fronteira de 2.2 + proibição de `dangerouslySetInnerHTML`) e Prettier.
- Nomes em inglês no código; textos para o usuário em pt-BR.
- Funções de domínio puras e pequenas; casos de uso com uma responsabilidade.
- Comentários só para o "porquê" não óbvio.
- Commits em uma linha no formato `tipo: descrição` (`feat`, `fix`, `docs`, `test`, `refactor`, `chore`, `sec`).

## 9.5 CI (GitHub Actions)

Workflow `ci.yml` em todo push na `main`:

| Job | Passos | Falha o CI se |
|---|---|---|
| `quality` | `pnpm install --frozen-lockfile` → lint → typecheck → testes de fronteira | Qualquer erro |
| `unit` | Vitest em `domain/` com cobertura | Teste falhando ou cobertura do domínio < 100% |
| `integration` | Postgres em `services` → migrations do zero → Vitest de integração | Qualquer falha |
| `e2e` | Build → `next start` em porta própria → Playwright (Chromium, celular e desktop) + axe | Qualquer falha |
| `security` | `pnpm audit --audit-level high`, verificação de lockfile, gitleaks | Vulnerabilidade alta ou crítica, ou segredo |
| `codeql` (workflow próprio) | Análise estática JavaScript/TypeScript | Alerta alto |
| `zap` (após o deploy) | OWASP ZAP baseline contra a URL publicada | Alerta alto |
| `lighthouse` (após o deploy) | Lighthouse CI em `/` e `/entrar` | Fora do orçamento de 6.8 |

- Actions fixadas por SHA, `permissions: contents: read` por padrão, sem segredos de produção no CI.
- Trabalho direto na `main` (decisão do dono do projeto). Proteção da `main`: sem force-push e sem apagar o branch. Como não há PR para barrar, **lint, typecheck, unitários e integração rodam localmente antes de todo push**; CI vermelho na `main` é prioridade máxima.
- Dependabot semanal (npm e GitHub Actions), agrupando atualizações de patch.

## 9.6 Definição de pronto (vale para toda tarefa)

- [ ] Critérios de aceite da fase atendidos.
- [ ] Testes novos escritos antes do código (TDD) e passando, rodados pelo `test-runner`, com o resultado informado.
- [ ] Lint, typecheck e CI verdes.
- [ ] Sem `TODO` sem issue, sem `console.log`, sem código morto.
- [ ] Mudança em auth, autorização ou dados pessoais: testes de 5.13 atualizados e `/security-review` sem achados abertos.
- [ ] Mudança de tela: estados completos (7.6), axe sem violações, testado em 360px.
- [ ] Migration nova: revisada, compatível com a versão anterior (expand/contract), testada do zero.
- [ ] Especificação e ADRs atualizados se alguma decisão mudou.
- [ ] Resumo "problema → como ficou" e push na `main` com o link do commit (nuvem) ou bloco de commit (local).
