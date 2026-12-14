# LuminIA — chat da área autenticada

## Estado atual

O chat flutuante aparece no canto inferior direito de todas as rotas iniciadas por `/app` quando há um usuário autenticado. A interface oferece abertura e minimização do painel, histórico em memória durante a navegação, envio por formulário, estado de carregamento, mensagens de erro, layout responsivo e foco automático no campo de mensagem.

O chat **chama o backend de verdade**. A tela usa `sendAiChatMessage()`, que envia `POST /ai/chat` pelo mesmo cliente HTTP do resto do app (com renovação de token). O backend valida o JWT, monta o contexto e chama o provedor configurado; se o provedor falhar, a resposta de erro chega à interface em vez de uma mensagem inventada.

O chat também tem **modo socrático**: em vez de entregar a explicação, a LuminIA faz uma pergunta por mensagem e avança em pistas. O modo pode ser ligado no próprio chat ou aberto pelo botão **Modo socrático** na resolução de questões.

## Fluxo

1. `lumina-app/src/components/AiChatWidget.tsx` mantém as mensagens e o modo ativo. A conversa fica guardada na aba (`sessionStorage`, `lib/luminia-memory.ts`, até 40 mensagens, sem imagens): volta depois de recarregar a página e some ao fechar a aba, ao sair da conta ou no botão "Nova conversa".
2. `lumina-app/src/lib/ai-chat.ts` envia `{ message, history, scheduleTaskId?, questionId?, mode? }` para `/ai/chat`. `history` leva só as falas **anteriores** à mensagem atual (até 20).
3. `lumina-backend/src/ai/ai.controller.ts` valida o usuário, tira a mensagem atual do fim do histórico se um app antigo a mandou lá (`chat-history.ts`) e, para alunos, junta o contexto do aluno (abaixo). Quando há `scheduleTaskId`/`questionId`, monta no servidor o contexto da tarefa ou da questão. No modo socrático, acrescenta a etapa da conversa e, sem questão, uma orientação para diagnosticar a dúvida sem presumir a matéria.
4. `lumina-backend/src/ai/ai.service.ts` escolhe o prompt socrático versionado (`SOCRATIC_PROMPT_VERSION`) e chama o provedor (Gemini, OpenRouter, Groq, OpenAI ou mock), respeita o limite por minuto de cada modelo e tenta os modelos de reserva em caso de falha.
5. A resposta normalizada (`{ message }`) volta para o widget.

O DTO limita cada mensagem a 4.000 caracteres e aceita apenas `user`/`assistant` no histórico; o serviço usa as 10 mensagens mais recentes como contexto. O limite global de requisições por IP fica em `RateLimitMiddleware` (padrão: 100 por minuto, configurável por `RATE_LIMIT_MAX` e `RATE_LIMIT_TTL_MS`).

## Contexto do aluno

Desde 14/12/2026 (B13, item 27), o servidor monta para alunos uma mensagem de sistema curta (`src/ai/student-context.ts`). Ela é guardada por 10 minutos por aluno. Se a busca falhar, a conversa segue sem ela.

O que entra:

- objetivo e curso pretendido, áreas prioritárias e minutos por dia, do cronograma ativo;
- a próxima prova marcada, em dias;
- até 3 assuntos com menor domínio (só os que têm 3 ou mais tentativas e domínio abaixo de 70%);
- questões e acerto dos últimos 7 dias.

Cuidados:

- não entra nome completo, e-mail nem escola;
- o texto digitado pelo aluno (objetivo, nome da prova) entra numa linha só, marcado como dado e nunca como instrução;
- equipe e professores não recebem esse contexto.

## Modo socrático

- **Entrada:** botão no cabeçalho do chat ou **Modo socrático** em `QuestionResolution`; o evento `askAi` leva `socratic: true` e o id da questão, sem enviar gabarito ou contexto pelo cliente.
- **Progressão:** a etapa vem do número de mensagens já enviadas pelo aluno (diagnóstico, conceito, estratégia e acompanhamento). Até 14/12/2026 o app mandava a mensagem atual dentro do histórico, e a conversa começava na etapa de conceito, pulando o diagnóstico; o servidor agora descarta essa cópia. O prompt proíbe pular para a resolução completa e exige uma pergunta por vez.
- **Questão objetiva:** antes da tentativa, o contexto continua sem a alternativa correta e sem o comentário do gabarito. Depois da tentativa, o resultado pode ser confirmado (ele já aparece na tela), mas o aluno precisa explicar o raciocínio antes de receber a explicação.
- **Sem provedor:** o mock não inventa conteúdo; devolve um roteiro fixo de perguntas e deixa claro que a IA não está configurada.
- **Prompt:** `src/ai/socratic-tutor.ts`, com versão explícita e testes de que a persona, as regras e o nome do aluno são preservados.

## Outros endpoints da LuminIA

- `GET /ai/lessons/task/:taskId`: resumo de teoria do tópico da tarefa, gerado na primeira abertura.
- `GET /ai/weekly-comment`: comentário sobre a semana de estudos. Os fatos vêm do resumo do servidor; sem provedor, a resposta é um comentário determinístico com os mesmos fatos.
- `POST /ai/questions/similar`: gera uma questão parecida a partir de uma referência acessível. O cliente envia só `{ questionId }`; o servidor carrega enunciado, alternativas e gabarito, valida o JSON da IA e salva a variação no workspace pessoal como `GENERATED`/`UNREVIEWED`. Sem provedor devolve 503; resposta estruturalmente inválida devolve 502 sem gravar nada. Detalhes em [RESOLUCAO_QUESTOES.md](RESOLUCAO_QUESTOES.md).

## Configuração

- `AI_PROVIDER` e `AI_MODEL` definem o provedor e o modelo principal.
- `AI_FALLBACK_MODELS` define a ordem de reserva.
- `AI_PROVIDER=mock` atende testes e desenvolvimento sem chave externa.
- Chaves e credenciais ficam somente no backend; não use variáveis `VITE_*` para segredos.

## Limites e pendências

- A conversa fica só na aba do navegador; não há histórico entre aparelhos nem entre sessões.
- Não há moderação de conteúdo nem proteção específica contra prompt injection além do isolamento do prompt de sistema e do contexto montado no servidor.
- A disponibilidade depende da cota e da latência dos provedores gratuitos. O `AiService` repete 502/503/504 no mesmo modelo e depois tenta o próximo; se todos falharem, a interface mostra o erro.
- A resposta é uma orientação de estudo, não uma correção oficial; a interface deve deixar claro que a IA pode errar.
- A questão parecida é conteúdo gerado, não oficial e sem revisão humana. Ela fica marcada como `UNREVIEWED` nos metadados e restrita ao workspace pessoal; não entra no banco central automaticamente.

## Persistência futura

Para conversas persistentes, adicione entidades de conversa e mensagem no backend, sempre vinculadas ao usuário autenticado. Defina retenção, exclusão, limites de contexto e tratamento de dados pessoais antes de ativar o recurso em produção.

## Critérios antes da produção

- autenticação e autorização na rota (já implementadas);
- rate limiting global e limite por minuto do provedor (já implementados);
- timeout no provedor e fallback entre modelos (já implementados no `AiService`); cancelamento pelo usuário ainda pendente;
- moderação e proteção contra prompt injection;
- observabilidade sem registrar conteúdo sensível por padrão;
- política de privacidade e retenção;
- testes de erro, indisponibilidade e respostas longas;
- aviso visível de que respostas de IA podem conter erros.
