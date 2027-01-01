# Liberação do beta fechado

Roteiro para abrir o beta (Fase 5 do plano de 12/12/2026). A infraestrutura (Worker, Vercel, banco) está em [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md). Este documento cobre:

- o que precisa estar pronto antes de convidar alunos;
- como liberar;
- como acompanhar o beta.

## 1. Antes de convidar alunos

Cada item tem um responsável. Os itens **bloqueantes** impedem a abertura.

| Item | Bloqueante | Situação | Onde |
|---|---|---|---|
| Backups do banco conferidos (plano, retenção e um teste de restauração) | Sim | Pendente | Painel do Supabase |
| Responsável legal e contato nos Termos (`LEGAL_ENTITY`) | Sim | Em andamento com o responsável do projeto (fora das pendências desde 18/12) | `lumina-app/src/content/legal.ts` |
| Regra para menores de idade (autorização dos responsáveis) | Sim | Em andamento com o responsável do projeto (fora das pendências desde 18/12) | Decisão jurídica |
| Monitoramento de erros (Sentry ou similar) | Não, mas recomendado | Pendente | Conta e DSN |
| Primeiro acesso guiado e "Próximo passo" (Fase 2) | Não | Feito (PR #77, mergeado em 18/12); conferido no navegador com a conta de aluno em 15/12 | — |
| Login real com Google testado | Sim, se o Google ficar ligado | Pendente | Uma conta Google de verdade |
| Check da CI obrigatório na `main` | Não | Pendente | GitHub › Settings › Branches |

## 2. Liberar

Ordem sugerida, um PR por vez. Espere a CI verde e, depois de cada merge, a publicação do site.

1. **Testes no navegador** (#72): a partir dele, o job `app-e2e` roda nos PRs seguintes.
2. **Health e pendências** (#73).
3. **Ajustes no celular** (este PR, empilhado sobre o #72).
4. **Fase 3: uso, feedback e custo** (#74). A migration `20261214120000_beta_observabilidade` **já está aplicada**. Antes do deploy, confirme com `npx prisma migrate status` em `lumina-backend`.
5. **LuminIA: contexto e memória** (#75).
6. **Primeiro acesso guiado** (#77, mergeado em 18/12): marcos do onboarding e do "Próximo passo" já registrados com `trackEvent` (`docs/BETA_OBSERVABILIDADE.md`); feedback por e-mail e link do Discord incluídos.

7. **Trilhas, filtros e formatação** (#78). As migrations `20261216120000_trilha_de_estudo` e `20261217120000_campos_multiplos` **já estão aplicadas** (16 e 17/12). Elas trocam `study_track` por `study_tracks` e acrescentam `teacher_profiles.subjects`; a API do #77 não lê essas colunas, então a ordem do deploy não importa mais.

A migration `20261215120000_feedback_por_email` (remove a tabela antiga de feedback) deve ser aplicada **depois** do deploy da API nova com `FEEDBACK_EMAIL_TO`. **Aplicada em 18/12**, com a API nova já no ar. Aplique só ela (`npx prisma db execute --file …` e `npx prisma migrate resolve --applied …`), nunca `migrate deploy` às cegas.

Cada merge na `main` publica o site e o app pelo Worker. A API na Vercel publica sozinha a partir da `main`.

### Variáveis da API (produção)

Além das do [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md#variante-api-na-vercel-em-vez-da-oracle), confira:

| Variável | Para quê | Sem ela |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_DRIVER=supabase` | Imagens da Captura, da importação de provas e das resoluções | Uploads falham. `/health/details` mostra o armazenamento como `misconfigured` |
| `AI_PROVIDER`, `AI_MODEL`, `AI_FALLBACK_MODELS` e a chave do provedor | LuminIA, correção de redação, gabarito | IA desligada (`off`) |
| `AI_MODEL_PRICES` | Custo por chamada. Inclua todo modelo em uso (em 14/12, faltava o `gemini-3.5-flash`) | O uso aparece em "sem preço", fora dos totais |
| `AI_USD_BRL` | Cotação gravada em cada chamada | 5,5 |
| `EMAIL_ENABLED`, `EMAIL_PROVIDER` e a chave | E-mails de aviso, além de verificação e senha | Só verificação e senha (`limited`) |
| `BETA_METRICS_EXCLUDE_DOMAINS` | Tira as contas de teste das métricas do beta | Padrão `lumina.dev,lumina.app,lumina.internal` |
| `FEEDBACK_EMAIL_TO` | Caixa que recebe o feedback | Botão recusa com aviso e o texto continua no formulário |
| `VITE_DISCORD_INVITE_URL` (build do app) | Convite do Discord no menu e no feedback; só `https://discord.gg/...` ou `https://discord.com/...` | No site publicado, usa o convite de `scripts/build-web.mjs` |

Nunca use `VITE_*` para chaves: o que começa com `VITE_` vai para o navegador.

## 3. Conferência depois do deploy

Entre com uma conta admin e uma de aluno de teste.

- [ ] `SITE/api/health` responde `{"status":"ok"}`.
- [ ] `SITE/api/health/details`, com o token do admin: banco `ok`; IA, e-mail e armazenamento como esperado. `degraded` só é aceitável se você souber qual serviço opcional está desligado.
- [ ] Login com e-mail e senha, e com Google se ele estiver ligado.
- [ ] Botão "Feedback" (canto inferior esquerdo):
  - mandar um feedback de teste;
  - conferir que ele chegou na caixa de `FEEDBACK_EMAIL_TO`;
  - responder e ver que a resposta vai para quem mandou.
- [ ] `/app/beta` carrega, sem as contas de teste nos cadastros.
- [ ] Depois do #78:
  - cadastro de aluno, depois do pagamento, pede os vestibulares (pode marcar mais de um) e cada um diz o que a Lumina tem;
  - aluno sem trilha vê "Escolha suas trilhas" no painel;
  - banco abre filtrado nas provas das trilhas, e o filtro de exame mostra só provas com questões, com a quantidade;
  - `SITE/api/public/exam-coverage` responde sem login.
- [ ] `/app/custos-ia`: nenhuma chamada nova em "sem preço" depois de uma pergunta à LuminIA.
- [ ] LuminIA:
  - responder uma pergunta;
  - recarregar a página: a conversa continua;
  - no modo socrático, a primeira resposta é uma pergunta de diagnóstico.
- [ ] No celular: painel, banco de questões, cronograma e redação abrem sem rolar para o lado, e o botão da LuminIA não cobre botões.

## 4. Convidar

- Comece com poucos alunos (5 a 10), de preferência que você consiga ouvir diretamente.
- Crie as contas ou conceda o Premium pela administração (`POST /billing/admin/grants`).
- Diga aos alunos:
  - é um beta;
  - o botão "Feedback" existe para eles contarem o que deu errado;
  - a nota da redação é uma estimativa.
- Não convide menores de idade antes da decisão do item 1.

## 5. Acompanhar (toda semana)

| Onde | O que olhar |
|---|---|
| Caixa de `FEEDBACK_EMAIL_TO` | Ler os feedbacks novos e responder. Organize com marcadores (lido, resolvido) no próprio e-mail |
| `/app/beta` › Ativação | Quem se cadastrou e não respondeu nada em 7 dias. Vale perguntar o motivo |
| `/app/beta` › Retenção | Semana 1 e semana 2 de cada grupo de cadastro |
| `/app/custos-ia` | Custo por aluno ao mês e funções mais caras |
| `/api/health/details` | Se algum serviço saiu de `ok` |
| Monitoramento de erros | Erros novos (quando estiver ligado) |

## 6. Se algo der errado

- **Site ou app:** volte a versão no histórico do Worker.
- **API:** na Vercel, promova o deploy anterior.
- **Migrations não se desfazem sozinhas.** Cada uma tem um arquivo de reversão em `lumina-backend/prisma/rollback/`. Faça backup antes de usar e só use junto com a volta do código.
- Se um problema afetar dados de alunos, pare os convites, registre o que aconteceu e avise os afetados.

## 7. Critérios para sair do beta

Para valer, defina os números antes de abrir. Sugestão:

- ativação acima de 50%;
- retenção na semana 2 acima de 30%;
- nenhum feedback de "algo deu errado" sem resposta há mais de uma semana;
- custo de IA por aluno ao mês abaixo do que o plano pago cobre;
- calibração da redação feita (dois avaliadores humanos), ou a nota mantida como estimativa.
