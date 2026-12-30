# Beta fechado: uso, feedback e custo

Fase 3 do plano do beta (14/12/2026). Serve para responder três perguntas: os alunos estão usando e voltando? O que eles contam? Quanto custa a IA por aluno?

Tela: **`/app/beta`** (só admin), no menu "Beta: uso". O feedback chega por e-mail. O custo continua em `/app/custos-ia`.

## Ativação e retenção

Calculadas a partir do que já existe no banco, sem rastrear cliques:

- **Cadastros:** alunos (independentes e de instituição) criados no período. Contas de teste ficam de fora pelo domínio do e-mail (`BETA_METRICS_EXCLUDE_DOMAINS`; padrão `lumina.dev`, `lumina.app` e `lumina.internal`).
- **Ativação:** respondeu uma questão, entregou um simulado ou enviou uma redação até 7 dias depois do cadastro. Montar o cronograma sozinho não conta.
- **Primeira vez em cada parte:** cronograma, questão, simulado, redação e LuminIA, com a mediana do tempo até a primeira vez.
- **Retenção:** o aluno voltou na semana 1 (do 7º ao 13º dia), 2 e 4, pelo registro de acessos (`access_logs`, guardado por 183 dias). Semana que ainda não terminou aparece como "—", não como zero.
- **Ativos em 7 e 30 dias:** todos os alunos com algum acesso, não só os novos.

## Marcos registrados pela tela

`POST /events` com um nome da lista fechada (`lumina-backend/src/beta/beta-metrics.ts`):

| Nome | Quando |
|---|---|
| `onboarding_started`, `onboarding_step`, `onboarding_completed`, `onboarding_skipped` | Primeiro acesso guiado (Fase 2) |
| `next_step_shown`, `next_step_clicked` | Cartão "Próximo passo" do painel |
| `feedback_opened` | Abriu o feedback |

Regras:

- sem texto livre;
- `props` aceita só `step` (identificador curto) e `page` (caminho da tela, sem parâmetros e com ids trocados por `:id`);
- limite de 300 por hora por conta;
- erro na gravação nunca atrapalha a tela.

No app, use `trackEvent(nome, { step, page })` de `lumina-app/src/lib/beta.ts`. Os marcos do primeiro acesso e do "Próximo passo" entram quando a branch da Fase 2 for juntada a esta.

## Feedback

- Botão "Feedback" no canto inferior esquerdo (no painel, ao lado do menu lateral) de todas as telas do app, depois do aceite dos Termos.
- Tipos: algo deu errado, ideia, gostei e outro.
- Até 2.000 caracteres e 10 envios por hora. A tela em que a pessoa estava vai junto, só o caminho.
- **Vai por e-mail e não fica no banco** (desde 15/12/2026). A caixa é `FEEDBACK_EMAIL_TO` no `.env` da API. O e-mail traz o tipo, a mensagem, a tela, o nome, o e-mail e o perfil de quem mandou.
- Responder o e-mail responde a quem mandou (reply-to). Exceção: com o Resend no modo antigo (`RESEND_FROM` fixo), o reply-to não vai; use o e-mail que aparece no corpo.
- Sem `FEEDBACK_EMAIL_TO`, ou se o envio falhar, a pessoa vê o aviso e o texto continua no formulário. Nada se perde calado.
- O envio direto (sem fila) funciona também no modo `auth-only` dos e-mails.

## Comunidade no Discord

`VITE_DISCORD_INVITE_URL` no build do app (só convite `https://discord.gg/...` ou `https://discord.com/...`). Com ele, aparecem "Comunidade no Discord" no menu lateral e um link no formulário de feedback. Vazio, nada aparece.

## Custo da IA por chamada

Cada chamada grava o custo com o preço e a cotação do momento (`docs/CUSTO_IA.md`). Modelo sem preço fica fora dos totais e aparece à parte.

## Banco e LGPD

Migration `20261214120000_beta_observabilidade`, que só acrescenta. Para reverter, use `prisma/rollback/20261214120000_beta_observabilidade.down.sql`.

- `product_events` fica com RLS ligado.
- A tabela `feedbacks` sai com a migration `20261215120000_feedback_por_email` (aplicar **depois** do deploy da API nova).
- **Exclusão da conta:** os marcos da pessoa são apagados. Os feedbacks ficam só na caixa de e-mail da equipe: apague-os lá se a pessoa pedir.
- **Cópia dos dados:** os marcos entram na cópia.
