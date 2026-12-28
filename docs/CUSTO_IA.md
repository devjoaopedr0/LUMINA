# Custo da IA por aluno

Implementado em 07/12/2026. Cada chamada de IA grava quantos tokens gastou, e a tela **Custo da IA** (`/app/custos-ia`, só administração) mostra:

- quanto a IA custa por aluno, por função e por modelo;
- a média por aluno projetada para o mês;
- a mediana e o percentil 90;
- o que foi gasto fora dos alunos (equipe, tarefas da plataforma, resumos em cache).

## Como funciona

1. **Contexto da chamada** (`src/ai/ai-usage.ts`). Quem chama a IA declara a função e o usuário com `withAiUsage({ feature, userId }, () => ...)`.
   - O contexto atravessa as promessas (`AsyncLocalStorage`), então as 10 a 15 chamadas paralelas de uma correção de redação ficam todas com o aluno certo.
   - Um contexto interno sem usuário herda o do externo.
2. **Gravação** (`AiService.recordUsage`). A cada resposta 200, o serviço lê o `usage` do provedor e grava em `ai_usage_events`:
   - tokens de entrada, de saída (raciocínio incluído), de raciocínio e de entrada em cache;
   - modelo e duração.

   Resposta vazia também é gravada, porque o provedor cobra. A gravação nunca derruba a chamada: um erro só vira aviso no log.
3. **Preço** (`AI_MODEL_PRICES`). Desde 14/12/2026 cada chamada grava o custo em US$ (`cost_usd`) e a cotação (`usd_to_brl`) do momento; uma mudança de preço depois não reescreve o passado. As chamadas antigas, sem custo gravado, saem dos tokens pela tabela atual. Regras:
   - modelos do OpenRouter terminados em `:free` custam zero;
   - um modelo sem preço grava o custo vazio e fica **fora dos totais**: a tela mostra quantas chamadas e tokens ficaram sem custo, em vez de contar zero.
4. **Relatório** (`GET /ai/usage?days=30`, só `ADMIN`; código em `src/ai/ai-usage-report.ts`). "Aluno" é a conta `STUDENT_INDEPENDENT` ou `STUDENT_INSTITUTION` com ao menos uma chamada no período. A média mensal é a média do período projetada para 30 dias.

A tabela guarda só contagens. Nada do texto enviado ou recebido é gravado. Na exclusão de conta (LGPD), as linhas ficam com a conta anônima: regra `keep` em `privacy/account-data.ts`.

## Funções registradas

| Código | Onde |
| --- | --- |
| `LUMINIA_CHAT` | Chat da LuminIA (`POST /ai/chat`) |
| `WEEKLY_COMMENT` | Comentário da semana do cronograma |
| `TOPIC_LESSON` | Resumo de teoria (da plataforma, em cache, sem aluno) |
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
| `ENEM_SKILLS` | Classificação do banco pelas habilidades do ENEM (script) |

Uma chamada nova de IA sem `withAiUsage` aparece como `OTHER`.

## Configuração

| Variável | Uso |
| --- | --- |
| `AI_USAGE_LOG` | `off` desliga a gravação |
| `AI_MODEL_PRICES` | `modelo=entrada/saída[/cache]` em US$ por milhão, separados por `;`. Padrão: `gemini-3.5-flash-lite=0.30/2.50/0.03`, de agregadores de preço em 12/2026; confira na página do Google |
| `AI_USD_BRL` | Cotação do relatório (padrão 5.5) |

## Banco

A tabela `ai_usage_events` vem da migration `20261207140000_ai_usage_events`. A reversão fica em `prisma/rollback/`.

## Estimativa antes da medição (07/12/2026)

Calculada pelos limites de tokens do código, sem uso real suficiente para medir:

- **Gratuito típico:** cerca de R$ 0,70 por mês.
- **Premium típico:** cerca de R$ 4 por mês.
- **Premium no teto de 200 mensagens por dia:** cerca de R$ 110 por mês.

Compare com o relatório depois de algumas semanas de uso.

## Testes

- `src/ai/ai-usage.spec.ts`: leitura de tokens, preços, contexto em paralelo, gravação no AiService (inclusive resposta vazia e falha ao gravar) e relatório.
- `src/ai/ai.controller.spec.ts`: só a administração acessa.
- `lumina-app/test/custo-ia.check.ts` e `test/menu-lateral.check.ts`.
