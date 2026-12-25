# Banco Multibancas

Etapa zero do projeto de captura de questões (12/2026). É a infraestrutura que recebe questões de vários vestibulares, exames e contribuições. O banco de questões continua sendo um só: tudo usa as tabelas `questions` e `question_alternatives` que já existem.

## Hierarquia

```
Banca (exam_boards)             INEP, Fuvest, UERJ (DSEA), UECE (CEV), Comvest, Vunesp
└─ Exame (exam_series)          ENEM, FUVEST, Vestibular Estadual UERJ, Vestibular UECE, Vestibular UNICAMP, Vestibular UNESP
   └─ Edição (exams)            ENEM 2024, FUVEST 2025 …  (a tabela "exams" que já existia: nome + ano)
      └─ Aplicação (exam_applications)   Regular, PPL, Reaplicação, 1º Exame de Qualificação…
         └─ Fase (exam_phases)           1º dia, 2º dia, 1ª fase, 2ª fase, Exame Discursivo…
            └─ Prova ou caderno (exam_papers)   Caderno Azul, Conhecimentos Gerais, Prova V… (com PDF e gabarito)
               └─ Questões (exam_paper_questions → questions)   número original, página
```

- Os níveis de **aplicação** e de **fase** são opcionais: uma edição sem aplicação cadastrada vale como "Regular".
- O nível de **exame** existe porque a mesma banca aplica exames diferentes. A Vunesp, por exemplo, faz o vestibular da UNESP e outros.
- As edições, provas e gabaritos antigos (`exams`, `exam_papers`, `answer_keys`) continuam como estão e ganham só as ligações novas.

## Formatos de questão (`questions.type`)

| Tipo | Como se responde | Correção | Onde fica a resposta |
| --- | --- | --- | --- |
| `MULTIPLE_CHOICE` | Uma alternativa | Automática | `question_alternatives.is_correct` |
| `TRUE_FALSE` | V ou F em cada afirmação | Automática; nota parcial = afirmações certas | `answer_data.statements[]` |
| `SUMMATION` | Soma das proposições corretas (01, 02, 04…) | Automática; certa só com a soma exata | `answer_data.propositions[]` |
| `NUMERIC` | Um número | Automática, com tolerância opcional | `answer_data.value`, `tolerance`, `unit` |
| `SHORT_TEXT` | Resposta curta | Automática, por lista de respostas aceitas (sem acento e caixa) | `answer_data.accepted[]` |
| `DISCURSIVE` | Texto livre | O aluno vê a resposta esperada e se autoavalia (acertei, em parte, errei) | `answer_data.expected`, `rubric` |
| `ESSAY` | Redação | Encaminha para a correção de redação que já existe | `answer_data.theme` |
| `COMPOSITE` | Questão com subitens | Cada subitem é uma questão filha (`parent_id`, `part_label` a, b, c…), com tipo próprio | — |

O enunciado aceita:
- Markdown, com tabelas em `| a | b |`;
- fórmulas em LaTeX (`$…$`, `$$…$$`);
- imagens da própria questão (`question_assets`), citadas como `![descrição](asset:ID)`.

A tentativa (`question_attempts`) guarda:
- `selected_position` nas de múltipla escolha;
- `response` (JSON) nas demais;
- `score`, de 0 a 1, para a nota parcial.

`is_correct` continua valendo para o domínio por assunto, o caderno de erros e as estatísticas.

## Origem, validação e publicação

| Campo | Valores |
| --- | --- |
| `source_type` (origem) | `OFFICIAL` (prova oficial), `AUTHORED` (autoral da Lumina), `PARTNER` (autoral de professor ou parceiro), `LICENSED` (licenciada), `CONTRIBUTION` (contribuição de aluno, não verificada), `GENERATED` (gerada por IA), `IMPORTED` (legado) |
| `answer_status` (gabarito) | `UNVERIFIED`, `OFFICIAL` (confere com o gabarito oficial), `REVIEWED` (revisado pela equipe), `DISPUTED` (contestado ou anulado) |
| `status` (publicação) | `DRAFT`, `IN_REVIEW`, `PUBLISHED`, `REJECTED`, `ARCHIVED` |

Campos que registram de onde a questão veio:
- banca, exame, ano, fase e caderno: pela prova (`exam_paper_questions`) ou pela edição (`exam_id`);
- disciplina e assunto;
- número original (`exam_number`);
- documento de origem: `source_url`, a prova em PDF e a página;
- licença.

**O aluno só vê questões `PUBLISHED`.** Os subitens aparecem dentro da questão-mãe.

## Revisão, duplicatas e histórico

- Toda criação, edição e mudança de status grava uma linha em `question_revisions`: quem fez, o que mudou, a nota e o momento.
- Fila de revisão com as questões `IN_REVIEW`: aprovar publica; rejeitar exige um motivo.
- Duplicatas aparecem pelo `content_hash` ou pelo mesmo exame + ano + número. "Mesclar" arquiva a cópia (`duplicate_of_id`) sem apagar as tentativas dos alunos.

## Integração

- **Banco de questões, nivelamento e caderno de erros:** todos os formatos.
- **Listas, simulados, simulado adaptativo e prova ENEM:** só `MULTIPLE_CHOICE`. O simulado guarda uma cópia da questão com a posição correta, e o cartão-resposta é de alternativas.
- **LuminIA, dicas e questão parecida:** recebem o tipo e a resposta no contexto.
- **Quadro branco:** continua ligado à questão e à tentativa.

## Onde está no código

- **Formatos:** `lumina-backend/src/questions/question-formats.ts` valida o gabarito (`answer_data`) e corrige a resposta. `question-view.ts` monta o que o aluno vê (sem gabarito) e a origem.
- **Visibilidade:** `question-visibility.ts` (`PUBLISHED_QUESTION`, `PUBLISHED_ALTERNATIVE_QUESTION`, `PUBLISHED_AUTO_GRADED_QUESTION`) entra em listagem, detalhe, semelhantes, listas, simulados, prova ENEM, nivelamento e cronograma.
- **Área da equipe:** `src/questions/exam-bank/` (`/exam-bank/*`), com regras puras em `exam-bank.rules.ts`.
- **App:** `/app/banco-multibancas` (`pages/ExamBankAdmin.tsx`, `components/exam-bank/BankQuestionEditor.tsx`). Do lado do aluno: `components/question/` (enunciado com tabelas e imagens, origem, resposta por formato).

## API

| Rota | O que faz |
| --- | --- |
| `GET /exam-bank/catalog` | Bancas → exames → edições, com a contagem de publicadas. Aberta a quem está logado (alimenta o filtro "Banca"). |
| `GET /exam-bank/summary` | Questões por situação, formato, gabarito e origem. |
| `POST /exam-bank/boards`, `PATCH /exam-bank/boards/:id` | Banca. |
| `POST /exam-bank/series`, `PATCH /exam-bank/series/:id` | Exame (ENEM, FUVEST…). |
| `POST /exam-bank/editions`, `GET /exam-bank/editions/:id` | Edição (exame + ano). O nome é o do exame (ex.: `FUVEST`) e o ano fica no campo próprio; um ano escrito no fim do nome é retirado (desde 17/12; antes nascia "FUVEST 2027" e virava outra prova no filtro). As telas mostram nome e ano juntos. Uma edição antiga com o mesmo nome é organizada no exame em vez de duplicada. |
| `GET /public/exam-coverage` | Sem login. Provas com questões publicadas, com anos e quantidade. Alimenta o filtro de exame do banco e o texto das trilhas do cadastro: uma prova publicada aparece sozinha. |
| `POST /exam-bank/applications`, `POST /exam-bank/phases` | Aplicação (regular, reaplicação, PPL) e fase (1ª fase, 2º dia). |
| `POST /exam-bank/papers` | Prova ou caderno de uma fase (nome, cor, língua, PDF). |
| `POST /exam-bank/papers/:id/answer-key` | Gabarito oficial do caderno. Confere as questões ligadas: igual → `OFFICIAL`; diferente ou anulada → `DISPUTED`. Nunca troca a alternativa sozinho. |
| `POST /exam-bank/questions`, `PATCH /exam-bank/questions/:id` | Cadastro e edição em qualquer formato, com subitens e o vínculo com o caderno. Nasce como `DRAFT`. |
| `POST /exam-bank/questions/import` | Lote em JSON (até 200), cada item como rascunho; erros voltam por posição. |
| `POST /exam-bank/questions/:id/status` | Enviar para revisão, aprovar (publica, com os subitens), rejeitar (motivo obrigatório), arquivar, voltar a rascunho. Publicar confere se o gabarito está completo. |
| `GET /exam-bank/questions/:id/revisions` | Histórico. |
| `POST /exam-bank/questions/:id/assets`, `DELETE …/assets/:assetId` | Imagem (PNG, JPEG, WebP ou GIF, até 2 MB, assinatura do arquivo conferida). Devolve o Markdown `![descrição](asset:ID)`. |
| `GET /questions/:id/assets/:assetId` | Imagem, com a mesma regra de acesso da questão. |
| `GET /exam-bank/duplicates`, `POST /exam-bank/questions/:id/merge` | Duplicatas e mescla. |
| `POST /questions/:id/attempt` | `selectedPosition` (múltipla escolha) ou `response` (demais formatos). |
| `PATCH /questions/:id/attempts/:attemptId/self-assessment` | Autoavaliação da discursiva (0, 0,5 ou 1), uma vez. Só então conta no progresso, no caderno de erros e no domínio. A resposta esperada e os critérios aceitam Markdown (fórmula, tabela, `asset:`); a figura citada só neles não aparece antes da resposta. O subitem aberto sozinho traz o texto-base em `parent`. |

`GET /questions` ganhou os filtros `type`, `status` (só a equipe vê além de `PUBLISHED`), `boardId` e `seriesId`.

## Enunciado

Markdown com `**negrito**`, fórmulas (`$…$`, `$$…$$`), tabelas (`| a | b |`, com a linha `|---|---|` para cabeçalho) e imagens sozinhas na linha (`![descrição](asset:ID)` ou `https://`). Nada vira HTML: o texto passa pelo leitor de `lib/rich-text.ts` e só a fórmula passa pelo KaTeX.

## Permissões

Gerenciar o banco exige a permissão `QUESTION_MANAGE` no banco central (o "Gestor do banco") ou a conta `ADMIN`.
