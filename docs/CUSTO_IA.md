# Custo da IA por aluno

Implementado em 07/12/2026; custo por operação, categoria e dia em 29/12/2026. Cada chamada de IA grava quantos tokens gastou, e a tela **Custo da IA** (`/app/custos-ia`, só administração) mostra:

- quanto a IA custa por aluno, por função e por modelo;
- a média por aluno projetada para o mês;
- a mediana e o percentil 90;
- quanto cada **categoria** gastou: alunos, instituições e equipe, administração;
- o custo médio por **operação** e quantas tentativas falharam;
- o histórico por dia (fuso de São Paulo).

## Como funciona

1. **Contexto da chamada** (`src/ai/ai-usage.ts`). Quem chama a IA abre uma operação com `withAiOperation({ feature, userId }, () => ...)`.
   - **Operação** é o que a pessoa pediu: uma mensagem, uma correção completa, uma geração. Repetições, trocas de modelo e falhas levam o mesmo `operation_id` e contam como uma só. Use `withAiUsage` para trocar só a função dentro de uma operação.
   - O contexto atravessa as promessas (`AsyncLocalStorage`), então as 10 a 15 chamadas paralelas de uma correção de redação ficam todas com o aluno certo.
   - Um contexto interno sem usuário herda o do externo.
2. **Gravação** (`AiService.recordUsage`). A cada resposta 200, o serviço lê o `usage` do provedor e grava em `ai_usage_events`:
   - tokens de entrada, de saída (raciocínio incluído), de raciocínio e de entrada em cache;
   - modelo e duração.

   - desfecho (`status`): `OK`, `EMPTY` (sem texto) ou `ERROR` (falhou, sem tokens e com custo zero);
   - categoria: `STUDENT`, `INSTITUTIONAL` (professor, coordenação e direção) ou `ADMIN` (administração e tarefas sem usuário). Importação de provas, geração de questões para o banco e habilidades do ENEM são sempre `ADMIN`.

   Resposta vazia também é gravada, porque o provedor cobra. A gravação nunca derruba a chamada: um erro só vira aviso no log.
3. **Preço** (`AI_MODEL_PRICES`). Desde 14/12/2026 cada chamada grava o custo em US$ (`cost_usd`) e a cotação (`usd_to_brl`) do momento; uma mudança de preço depois não reescreve o passado. As chamadas antigas, sem custo gravado, saem dos tokens pela tabela atual. Regras:
   - modelos do OpenRouter terminados em `:free` custam zero;
   - um modelo sem preço grava o custo vazio e fica **fora dos totais**: a tela mostra quantas chamadas e tokens ficaram sem custo, em vez de contar zero.
   - preço com aumento anunciado troca sozinho na data (`SCHEDULED_MODEL_PRICES`): Gemini 3.6, 3.7 e 3.8 Flash dobram em 01/01/2027.
4. **Relatório** (`GET /ai/usage?days=30`, só `ADMIN`; código em `src/ai/ai-usage-report.ts`). "Aluno" é a conta `STUDENT_INDEPENDENT` ou `STUDENT_INSTITUTION` com ao menos uma chamada no período. A média mensal é a média do período projetada para 30 dias. Linhas antigas não têm operação nem categoria: cada chamada vale uma operação, e a categoria sai do tipo de conta.

A tabela guarda só contagens. Nada do texto enviado ou recebido é gravado. Na exclusão de conta (LGPD), as linhas ficam com a conta anônima: regra `keep` em `privacy/account-data.ts`.

## Funções registradas

| Código | Onde |
| --- | --- |
| `LUMINIA_CHAT` | Chat da LuminIA (`POST /ai/chat`) |
| `WEEKLY_COMMENT` | Comentário da semana do cronograma |
| `TOPIC_LESSON` | Resumo de teoria (fica em cache; o custo conta para quem pediu primeiro) |
| `SIMILAR_QUESTION` | "Criar questão parecida" |
| `QUESTION_ADAPTATION` | "Adaptar para meus alunos" (a proposta e a conferência do gabarito) |
| `ANSWER_KEY` | Gabarito inteligente: explicação e sugestão |
| `ESSAY_OCR` | Leitura das fotos da redação |
| `ESSAY_GRADING` | Correção da redação (competências e avaliadores) |
| `ESSAY_REVIEW` | Sugestão da IA na revisão humana |
| `FLASHCARDS` | Geração de flashcards |
| `MATERIALS` | Perguntas e questões a partir dos materiais |
| `NOTEBOOK` | Cadernos de repertórios e fórmulas |
| `QUESTION_SCAN` | Scanner de questões |
| `SOLUTION_REVIEW` | Resolução de questões (antes contava no chat) |
| `EXAM_IMPORT` | Importação de provas em PDF |
| `QUESTION_GENERATION` | Questões geradas para o banco |
| `ENEM_SKILLS` | Classificação do banco pelas habilidades do ENEM (script) |

Uma chamada nova de IA sem `withAiOperation` aparece como `OTHER`.

## Configuração

| Variável | Uso |
| --- | --- |
| `AI_USAGE_LOG` | `off` desliga a gravação |
| `AI_MODEL_PRICES` | `modelo=entrada/saída[/cache]` em US$ por milhão, separados por `;`. Só é preciso para mudar a tabela do código (`DEFAULT_MODEL_PRICES`), conferida em 29/12/2026 nas páginas do Google e do Groq. O Google não lista mais `gemini-3.5-flash` e `gemini-3.7-flash`; esses valores são de agregadores |
| `AI_USD_BRL` | Cotação do relatório (padrão 5.5) |

## Banco

A tabela `ai_usage_events` vem da migration `20261207140000_ai_usage_events`. A `20261228120000_ai_usage_operacoes` acrescenta `category`, `operation_id` e `status` e precisa ser aplicada **antes** do deploy: sem ela o relatório falha e o uso não é gravado. A reversão de cada uma fica em `prisma/rollback/`.

## Estimativa antes da medição (07/12/2026)

Calculada pelos limites de tokens do código, sem uso real suficiente para medir:

- **Gratuito típico:** cerca de R$ 0,70 por mês.
- **Premium típico:** cerca de R$ 4 por mês.
- **Premium no teto de 200 mensagens por dia:** cerca de R$ 110 por mês. O teto caiu para 100 em 30/12/2026, o que reduz a parte das mensagens pela metade.

Compare com o relatório depois de algumas semanas de uso.

## Testes

- `src/ai/ai-usage.spec.ts`: leitura de tokens, preços, contexto em paralelo, gravação no AiService (inclusive resposta vazia e falha ao gravar) e relatório.
- `src/ai/ai.controller.spec.ts`: só a administração acessa.
- `lumina-app/test/custo-ia.check.ts` e `test/menu-lateral.check.ts`.
