# Captura Inteligente de Questões (item 65)

> **Status (08/12/2026):** migration `20261209120000_captura_inteligente` **aplicada** (RLS ativo nas 7 tabelas). Supabase Storage configurado e testado: grava, lê, apaga e recusa acesso público. Leitura real testada com `gemini-3.5-flash-lite` numa questão autoral com gráfico e alternativa coberta: transcreveu sem inventar, marcou `[ilegível]`, não marcou gabarito e pediu conferência. Foto sem questão foi recusada com o motivo. **Falta o teste no navegador com conta de aluno.** Testes automáticos passam (veja "Testes").

Substitui o antigo Scanner de questões (`docs/SCANNER_QUESTOES.md`). A rota antiga `/app/question-scanner` agora redireciona para a nova.

## Fluxo do aluno

**Fotografar → Reconhecer → Conferir → Salvar → Resolver ou compartilhar**

1. **Fotografar** (`/app/capturar-questao`). O aluno usa a câmera, a galeria ou um arquivo; são aceitos JPG, JPEG, PNG e WEBP.
   - Pode enviar até 6 páginas, na ordem.
   - Em cada página, recorta pelos cantos, gira, escolhe um filtro, refaz a foto ou acrescenta outra página.
   - Também pode reordenar e remover páginas.
   - Tudo isso acontece no aparelho, que envia um JPEG de no máximo cerca de 2,5 MB.
2. **Reconhecer.** `POST /question-captures/:id/process` responde 202 e a leitura roda em segundo plano. O app consulta o andamento a cada 2,5 s.
3. **Conferir.** A foto original fica ao lado do formulário, e todo campo pode ser editado.
   - Aparecem a confiança, os trechos ilegíveis, os elementos visuais e as alternativas possivelmente cortadas.
   - Campos que a LuminIA deduziu levam a marca "sugerido pela LuminIA".
   - Figuras são recortadas pelo próprio aluno, a partir da foto.
   - Se a leitura falhar, o aluno pode digitar a questão à mão.
4. **Salvar.** A questão vai para o **acervo particular** (workspace pessoal), que só o dono vê. Nada é publicado automaticamente.
5. **Resolver ou compartilhar** (`/app/capturar-questao/acervo/:id`).
   - "Resolver questão" abre o quadro branco ligado à questão.
   - Se o aluno informou o gabarito, a questão tem correção automática.
   - "Enviar para revisão" manda uma cópia para o banco compartilhado.

## Leitura (o que a IA faz e não faz)

`question-capture-schema.ts`, versão do prompt `captura-v1`:

- **Transcreve:**
  - número original, enunciado, textos de apoio, instruções;
  - alternativas (e se estão completas), proposições (V/F e somatório), subitens;
  - fórmulas em LaTeX (`$…$`) e tabelas em Markdown.
- **Descreve** elementos visuais (imagem, gráfico, tabela, diagrama, mapa, ilustração, fórmula), indicando a página e se são necessários para resolver.
- **Sugere** área, disciplina, assunto, subassunto e dificuldade. Esses campos ficam na lista `inferidos`, separados do que foi extraído da foto.
- **Não:** inventa, completa, resolve, presume o gabarito ou certifica. O que não dá para ler vira `[ilegível]` e entra em `trechos_ilegiveis`.
- O backend valida a saída com rigor (`parseCaptureReading`):
  - JSON fora do formato conta como falha, e a cota é devolvida;
  - foto sem questão legível também falha, com o motivo.
- **Provedores:**
  - a cadeia `AI_VISION_MODELS` já existente, via `AiService.generateStructured` com várias imagens;
  - hoje: `gemini:gemini-3.5-flash-lite`, `gemini:gemini-3.5-flash` e, de reserva, `openrouter:google/gemma-4-31b-it:free` e `openrouter:google/gemma-4-26b-a4b-it:free`;
  - o modelo usado e a versão do prompt ficam gravados em `question_scan_processing`.

## Estados

- **Captura:** UPLOADED → PROCESSING → COMPLETED, NEEDS_REVIEW (confiança baixa ou trechos ilegíveis) ou FAILED.
  - Uma leitura presa há mais de 3 minutos pode ser refeita.
  - São no máximo 3 tentativas por captura.
- **Publicação:** PRIVATE → PENDING_REVIEW → APPROVED, REJECTED ou NEEDS_CORRECTION. O aluno pode cancelar o envio (WITHDRAWN, que conta como PRIVATE).

## Sem cobrança em dobro

- `process` é idempotente enquanto a leitura está em andamento: o segundo pedido devolve a mesma captura e não desconta nada.
- A reserva da captura é atômica (`updateMany` condicionado). Se a reserva falha, a cota consumida é devolvida.
- Se a leitura falha (erro do provedor, JSON inválido ou foto ilegível), a cota é devolvida.
- O resultado só é gravado se ainda for a mesma execução, para uma leitura antiga não sobrescrever uma nova.

## Origem e direitos

- A origem é sempre uma **declaração do aluno**, sem verificação e sem selo oficial.
  - Ela aparece como "(origem declarada pelo aluno, não verificada)".
- **Podem ser enviadas ao banco** (decisão do usuário: "Autoral + provas oficiais"):
  - provas oficiais (ENEM, FUVEST, UNICAMP, UERJ, UECE, UNESP e outras), desde que tenham instituição e ano. Quem revisa confirma os direitos ao publicar (`rightsChecked`);
  - questões autorais, com declaração de autoria e autorização de publicação.
- **Ficam só no acervo:** livro, apostila, atividade escolar, outra origem e origem desconhecida.

## Duplicadas

`capture-duplicates.ts` compara a questão com o banco publicado e com o que está em revisão:

| Critério | Pontuação |
|---|---|
| Mesmo texto (hash) | 1 |
| Mesma foto (sha256) | 0,95 |
| Mesma prova, ano e número | 0,9 |
| Texto parecido (trigramas) | proporcional |
| Alternativas parecidas | proporcional |

- A partir de 0,85 a duplicada é "provável"; a partir de 0,55, "possível".
- **Nada é juntado automaticamente.**
  - Duplicada exata visível: o envio é recusado (409 `DUPLICATE`) e o aluno pode sugerir uma correção na existente.
  - Parecidas: o aluno precisa confirmar que conferiu (409 `POSSIBLE_DUPLICATES`).
  - Questões em revisão aparecem sem o conteúdo.

## Resoluções colaborativas

- Várias por questão, cada uma com texto passo a passo (com fórmulas), método, até 6 imagens e, se o aluno quiser, uma cópia do quadro.
- Aparecem na hora, marcadas como "Contribuição de estudante" e com o primeiro nome do autor. Um aviso diz que a LUMINA não certifica.
- O autor pode editar (as 30 últimas versões ficam no histórico) e excluir.
- Os outros alunos podem votar "Ajudou" e denunciar.
- Três denúncias de pessoas diferentes ocultam a resolução, e o autor é avisado.
- A LuminIA pode comentar a resolução a pedido do autor (gasta cota), sem dizer se está certa.
- Limite de 20 resoluções por dia por aluno.
- **Moderação:** em `/app/banco-multibancas`, na aba "Contribuições e denúncias", quem gerencia o banco publica (confirmando os direitos), pede correção (com nota), rejeita, e oculta, remove ou restaura resoluções.

## Endpoints

| Método | Rota | O quê |
|---|---|---|
| POST, GET | `/question-captures` | criar e listar capturas |
| GET, DELETE | `/question-captures/:id` | ver e descartar |
| POST | `/question-captures/:id/images` | enviar página (base64, até 5 MB no corpo) |
| PUT | `/question-captures/:id/images/order` | reordenar |
| GET, DELETE | `/question-captures/:id/images/:imageId` | ver e remover página |
| POST | `/question-captures/:id/process` | reconhecer (202) |
| POST | `/question-captures/:id/save` | salvar no acervo |
| GET | `/my-questions` | listar o acervo |
| GET, PATCH, DELETE | `/my-questions/:id` | ver, editar e excluir questão |
| POST, DELETE | `/my-questions/:id/figures[/:assetId]` | figuras |
| GET | `/my-questions/:id/duplicates` | parecidas |
| POST, DELETE | `/my-questions/:id/publication` | enviar e cancelar envio |
| POST | `/questions/:questionId/reports` | sugerir correção ou denunciar questão |
| GET, POST | `/questions/:questionId/solutions` | listar e criar resolução |
| PATCH, DELETE | `/questions/:questionId/solutions/:sid` | editar e excluir |
| GET | `…/solutions/:sid/revisions` | histórico |
| POST, DELETE | `…/solutions/:sid/vote` | voto |
| POST | `…/solutions/:sid/reports` | denúncia |
| POST, GET, DELETE | `…/solutions/:sid/images[/:imageId]` | imagens |
| POST | `…/solutions/:sid/ai-review` | comentários da LuminIA |
| GET | `/exam-bank/contributions`, `/exam-bank/reports` | moderação |
| PATCH | `/exam-bank/reports/:id` | decidir denúncia |

## Segurança e limites

- Cada rota confere o dono. Fotos e figuras ficam num bucket **privado** e são servidas pela API, que confere a sessão; não há link público.
- Imagens são validadas pelos bytes (assinatura do formato, dimensões reais, até 3 MB, lado mínimo de 400 px nas páginas e de 24 px nas figuras) e recebem um sha256.
- Limites:
  - 30 capturas por hora;
  - 20 capturas abertas;
  - 3 leituras por captura;
  - 10 envios ao banco por dia;
  - 20 figuras por questão.
- Capturas não salvas são apagadas, com as fotos, depois de 30 dias (job `captures`, a cada 6 h).
- **LGPD:**
  - na exclusão da conta, os arquivos do aluno são apagados do Storage depois da transação, menos os que ainda são referenciados por alguma imagem de questão;
  - a cópia enviada ao banco tem arquivos próprios, por isso não depende do acervo do aluno;
  - denúncias, contribuições, resoluções e votos entram no mapa de `account-data.ts`.

## Banco de dados (migration `20261209120000_captura_inteligente`, NÃO APLICADA)

- **Novas tabelas** (todas com RLS ativo):
  - `question_scan_images`
  - `question_contributions`
  - `question_solutions`
  - `question_solution_revisions`
  - `question_solution_votes`
  - `question_solution_images`
  - `content_reports`
- **Novos enums:** `ContributionStatus`, `SolutionStatus`, `ReportStatus`. O enum `QuestionScanStatus` ganhou UPLOADED e NEEDS_REVIEW.
- **Colunas novas** em `question_scan_uploads`, `question_scan_processing` e `question_assets`. Em `question_assets`, a coluna `data` passou a aceitar nulo, e entraram `storage_key`, `kind` e `position`.
- **Rollback:** `lumina-backend/prisma/rollback/20261209120000_captura_inteligente.down.sql`.

## Configuração

```
STORAGE_DRIVER=supabase        # local só em desenvolvimento (pasta .storage)
SUPABASE_URL=                  # pedir ao responsável
SUPABASE_SERVICE_ROLE_KEY=     # pedir ao responsável; só no servidor
STORAGE_BUCKET=lumina-privado  # criado na primeira gravação, privado
```

Sem `STORAGE_DRIVER`, o envio de fotos responde 503 com uma mensagem clara.

## Testes

- **Backend:**
  - `src/questions/capture/capture.spec.ts`: leitura, imagens, duplicadas e direitos;
  - `capture.service.spec.ts`: captura, leitura em segundo plano sem cobrança em dobro, acervo, publicação e resoluções;
  - `src/storage/storage.spec.ts`;
  - ajustes em `exam-bank.spec.ts` e `serverless.spec.ts`.
- **App:** `test/captura-inteligente.check.ts`. Cobre os formatos aceitos, a resolução mínima, a ordem das páginas, o formulário que nunca marca o gabarito, V/F, somatório e subitens sem gabarito, figuras, direitos e a limpeza da declaração.

## Limitações conhecidas

- O que o servidor guarda é a página **depois do recorte e do giro** feitos no aparelho, não o arquivo bruto. Com "Foto inteira" e o filtro "Original", a imagem é a foto inteira, só reduzida.
- A IA não recorta figuras sozinha (não devolve coordenadas): o aluno recorta.
- Figuras recortadas antes de salvar são enviadas logo depois de salvar. Se o envio falhar, o aluno vê um aviso e pode reenviar pelo acervo.
- Arquivos de uma questão apagada por outro caminho (por exemplo, pela equipe no banco) podem ficar órfãos no Storage.
- As rotas antigas do scanner (`/simulations/question-scans/…`) continuam no backend, sem tela no app.
