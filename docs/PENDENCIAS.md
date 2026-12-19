# Pendências da Lumina

Atualizado em 18/12/2026, em ordem de prioridade. O site, o app e a API estão no ar em `https://luminaeduapp.com.br`, e `/api/health` responde 200. A Vercel direta recusa quem não passa pelo Worker. A `main` está em `34c8dae`: Fases 2–5 do beta (PRs #72 a #77) mergeadas entre 14 e 18/12. A API em produção já é a do #77 (conferido em 18/12: `POST /api/feedback` pede login e a lista antiga de feedback do admin responde 404).

O PR #78 (trilhas no cadastro, matérias do professor, filtros de várias opções, formatação das questões e preparo para provas novas) foi mergeado em 18/12 e está no ar: `GET /api/public/exam-coverage` responde 200 e o app publicado já traz o código novo. As duas migrations dele (`20261216120000_trilha_de_estudo` e `20261217120000_campos_multiplos`) **já estão aplicadas** em produção; a API do #78 usa as colunas novas. A `20261215120000_feedback_por_email` foi aplicada em 18/12: a tabela antiga `feedbacks` não existe mais e todas as migrations estão em dia.

Situação de cada funcionalidade: `docs/FUNCIONALIDADES_GERAIS.txt`.

## P0 — Preparação para o beta fechado

Plano de 12/12/2026, em fases. Coluna "Você": o que depende de acesso, conta ou decisão sua.

**Situação em 18/12/2026:** o lado do código do P0 está concluído (Fases 1–5). Restam dois bloqueios que não dependem do repositório: backups do Supabase e monitoramento de erros. O beta fechado não deve abrir antes deles. A parte jurídica (responsável e contato nos Termos, Política de Privacidade e regra para menores) saiu da lista em 18/12: está sendo resolvida pelo responsável do projeto.

| Fase | Item | Situação | Você |
|---|---|---|---|
| 1 | Conferir os backups do banco (plano e retenção no Supabase) | Pendente | Acesso ao painel do Supabase |
| 1 | Monitoramento de erros no app e na API | Pendente | Conta no Sentry (ou similar) e a DSN |
| 1 | Saúde separando o essencial do opcional | **Feito em 14/12**: `GET /health` continua público e só testa o banco; `GET /health/details` (só admin) mostra banco, IA, e-mail e armazenamento, cada um como essencial ou opcional | — |
| 2 | Primeiro acesso guiado e "Próximo passo" explicado no painel | **Feito (PR #77, mergeado em 18/12)**, conferido no navegador com a conta de aluno em 15/12; inclui feedback por e-mail e link do Discord (`VITE_DISCORD_INVITE_URL`) | Criar o convite do Discord e definir `VITE_DISCORD_INVITE_URL` no deploy |
| 3 | Eventos de uso e painel de ativação e retenção | **Feito (PR #74)**, migration aplicada; tela `/app/beta` conferida com a conta de admin em 16/12 (sem contas de teste nos cadastros, marcos chegando, troca de período) | — |
| 3 | Feedback dentro do app | **Feito (PRs #74 e #77)**; desde 15/12 vai por e-mail (`FEEDBACK_EMAIL_TO`) e não fica no banco. A API nova está no ar desde 18/12 e a tabela antiga foi apagada no mesmo dia (só tinha o feedback "[teste]" de 15/12) | `FEEDBACK_EMAIL_TO` no deploy e um feedback de teste em produção; ligar a caixa `contato@` (P2 item 7) |
| 2 | Trilha de estudo no cadastro e formatação das questões | **Feito (PR #78, mergeado em 18/12).** Aluno marca um ou mais vestibulares (ENEM, Fuvest, Unicamp, Unesp, Uerj ou Outro); quem entra pelo Google escolhe no painel. Professor marca até 5 matérias. Banco com filtros de várias opções. Enunciados com referência separada do comando e fórmulas e imagens em todas as telas; o cartão da questão não mostra mais número na prova nem link para o PDF. Conferido no navegador com aluno e admin em 17/12 | — |
| 3 | Custo de IA: custo desconhecido à parte; preço e câmbio gravados por chamada | **Feito (PR #74)** | Preço do `gemini-3.5-flash` em `AI_MODEL_PRICES` |
| 4 | Testes no navegador das jornadas do aluno (Playwright) | **Feito (PR #72)**; job `app-e2e` na CI | — |
| 4 | Revisão das telas principais no celular; contexto e memória da LuminIA | Celular **feito (PR #76)**; LuminIA **mergeada na `main` em 16/12 (PR #75)**: histórico, memória da aba e contexto com revisões vencidas e cronograma do dia | — |
| 5 | Documentação de liberação: variáveis, deploy, checklist | **Feito (PR #76)**: `docs/BETA_LIBERACAO.md` | — |

## P1 — Configuração

| # | Item | Situação |
|---|---|---|
| 1 | `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` no deploy da API | Pendente. Sem elas, Captura e importação de provas não guardam imagens em produção (`/health/details` vai mostrar, depois do deploy). |
| 2 | Builds de branch na Cloudflare | Pendente. Falham em todo PR desde o #57; desligar ou trocar o comando. |
| 3 | Login real com Google | Pendente. Entrar uma vez com uma conta Google de verdade. |
| 4 | Check da CI obrigatório na `main` | Pendente. A CI roda em todo PR (PR #67), mas não bloqueia o merge. |
| 5 | E-mails de aviso | Na configuração local só saem verificação e senha (`EMAIL_ENABLED` diferente de `true`). Conferir a produção com `/health/details` depois do deploy e ligar quando os avisos forem para o beta. |

## P2 — Antes de abrir para o público

| # | Item | Situação |
|---|---|---|
| 7 | Caixa `contato@luminaeduapp.com.br` | Pelo Cloudflare Email Routing: trocar o MX nulo pelos MX da Cloudflare e editar o SPF da raiz. |

## P3 — Antes de cobrar

| # | Item | Depende de |
|---|---|---|
| 8 | Cobrança real (Asaas) | Conta, chaves, preços e teste no sandbox. A Vercel Hobby só permite uso não comercial: para cobrar, passar ao plano Pro ou mudar a API de lugar. |

## P4 — Conteúdo do Banco Multibancas

Detalhes em `docs/IMPORTACAO_PROVAS.md` › Pendente.

- **ENEM 2024, 2º dia, azul:**
  - as 75 questões antigas estão sem imagem (33 citam figura);
  - reenviar as páginas 11, 16, 20 e 25;
  - 121 e 127 publicadas em 19/12 com o gabarito oficial (A e E), depois de conferir as figuras; a 129, anulada pelo INEP, foi arquivada em 18/12;
  - a 148 foi transcrita errado.
- **ENEM 2024, 2º dia: duplicadas retiradas (18/12).** Eram 91 publicadas para um dia de 90 questões: 87 do azul e 4 cópias ligadas só ao Caderno 5 (as do azul 100, 109, 135 e 153). As 4 cópias foram arquivadas com nota; duas estão num gabarito de professor (`answer_key_items`), que continua funcionando. Também saiu o código de rodapé do PDF ("*020325AZ4*", "*020325AZ20*") da alternativa E das questões 100 e 153 do azul. Agora são 87 de 90, uma por número. A 129, anulada no gabarito oficial, foi arquivada com nota; a 121 (A) e a 127 (E) foram publicadas em 19/12 com o gabarito oficial. Ficam 89 de 90, uma por número; só a anulada fica de fora.
- **ENEM 2024, caderno 5 (rascunho):** importar as 11 que faltam (os 4 pares duplicados foram resolvidos em 18/12).
- **FUVEST 2027 concluída (18/12):** 79 de 80 publicadas. A 21 ganhou a tabela "Técnicas de produção e organização produtiva da mineração de prata (1550-1699)" e o crédito, copiados do PDF oficial (pág. 9), e foi publicada com a resposta A. A 23 foi anulada pela FUVEST (gabarito retificado de 04/11/2026): o enunciado oficial dá "35° Leste" para Porto de Galinhas, que fica a oeste, e nenhuma alternativa confere. Ela foi arquivada com essa nota, porque o banco não tem como mostrar questão sem resposta.
- **Provas novas:** passo a passo e prioridade em `docs/VESTIBULARES_PROXIMOS.md`. Uma prova publicada aparece sozinha no filtro e nas trilhas (#78). A UNESP ainda não tem edição cadastrada.
- **Limpeza de 17/12 (feita):** apagadas as provas de teste DEBUG12, PROBE, PROBE12, VALID e VALID11; "FUVEST 2027" virou "FUVEST" (ano 2027), com as 80 questões.
- **Questões de teste apagadas (18/12):** "Quanto é 7 x 8?" (sem prova) e duas marcadas como ENEM 2022 ("A sequência 2, 4, 8, 16, ... é do tipo:") e ENEM 2023 ("Considere a função f(x) = 2^x..."), sobras das questões de exemplo, sem caderno. Cada uma tinha só as 4 alternativas; nada dependia delas (nenhuma resposta, simulado ou caderno). O banco publicado ficou com ENEM 2024 2º dia (87, depois de retirar as duplicadas) e FUVEST 2027 1ª fase (79).
- **Dados dos enunciados** (varredura de 16/12): 32 citam figura ou tabela sem imagem, a ENEM 148 não tem 5 alternativas e há erros de leitura do PDF (ex.: "in formato"). A exibição já separa a referência do comando sem mudar o banco (#78).
- **Auditar a numeração dos outros cadernos do ENEM:** a importação de 13/11 ligou o caderno 5 ao azul com o número errado.
- **Testar no navegador:**
  - a geração "Gerar com a LuminIA";
  - "Importar tudo" numa prova nova;
  - a moderação da Captura no admin.

## P5 — Validação com material real

- Fotos reais de redação manuscrita, cartão-resposta impresso e marcado à mão e questões impressas, em 2–3 celulares.
- Calibração da redação (C4 e C2, dois avaliadores).
- Validação docente das 416 habilidades do ENEM sugeridas pela IA.
- Repetir a medição do gabarito sugerido com o modelo de produção.

## P6 — Funcionalidades

| Item | Situação |
|---|---|
| ~~52. Metas pessoais~~, ~~35. Véspera~~, ~~36. Estratégia de prova~~, ~~44/45. Gamificação e conquistas~~ | Feitos em 05–06/12 (PRs #61, #65, #68, #69). |
| 54. PWA e modo offline | Pendente |
| 51. Notificações por e-mail e push | Pendente (hoje só dentro do app) |
| 25. Busca na web e 26. mapas mentais da LuminIA | Decidir se ficam ou saem |
| 46. Desafios entre turmas | Planejado |
| 53. Painel dos responsáveis | Depende da decisão jurídica sobre consentimento |
| Professores parceiros na geração de questões | Etapa seguinte da importação |
| 62. Marketplace | Fase 4 |

## P7 — Limpeza

Branches locais que nunca entraram na `main`: `codex/luminia-chat-dashboard`, `codex/redacao-prompt-v2`, `feat/auth-backend`, `feat/forgot-password` e `refactor/decouple-lumina-app-from-landing`. Conferir e apagar as que não servem mais.
