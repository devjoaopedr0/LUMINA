# Importação de provas em PDF e questões geradas pela LuminIA

Implementado em 08/12/2026, na branch `codex/importacao-provas`. A base é o [Banco Multibancas](BANCO_MULTIBANCAS.md): banca → exame → edição → aplicação → fase → caderno.

## Decisões do usuário (08/12/2026)

- Quem importa as provas é a equipe do banco: permissão `QUESTION_MANAGE` ou conta `ADMIN`.
- As questões "no estilo de" são geradas pela própria LuminIA. Depois entram os professores parceiros, com origem `PARTNER`.
- Uma questão gerada é **publicada direto** quando passa nas conferências automáticas. Não espera revisão humana.
- Para o aluno, a origem aparece como **"Gerada pela LuminIA · estilo FUVEST"**. Nunca aparece como "previsão" nem como prova oficial.

## Parte 1: importar prova em PDF

Caminho: **Banco Multibancas → Bancas e provas → edição → caderno → "Importar PDF"**. A tela fica em `/app/banco-multibancas/provas/:paperId`.

1. **PDF.** A equipe escolhe o PDF oficial e informa o link de onde ele veio.
   - O navegador transforma cada página em JPEG (1400 px de largura) com o `pdfjs-dist` e extrai o texto.
   - Cada página vai para a API numa chamada separada. O PDF inteiro nunca passa pela API, porque a Vercel recusa envios acima de 4,5 MB.
   - As imagens ficam no Supabase Storage, em `exam-papers/<caderno>/page-NNN.jpg`. A coluna `exam_paper_pages.image_url` guarda o endereço como `storage:<chave>`.
   - Se a importação parar no meio, basta escolher o mesmo PDF: só são enviadas as páginas que faltam.
2. **Leitura.** A LuminIA lê uma página por chamada, junto com a anterior e a seguinte, recebendo a imagem e o texto do PDF.
   - Entram só as questões que **começam** na página atual.
   - A página anterior serve para pegar o texto de apoio compartilhado ("Texto para as questões 3 e 4").
   - A página seguinte serve para completar a questão que continua nela.
   - Como cada leitura é independente, a tela lê duas páginas ao mesmo tempo, dá para repetir uma página e a importação retoma de onde parou.
   - A situação de cada página fica em `exam_paper_pages.read_status`: `PENDING`, `READING`, `DONE` ou `FAILED`.
   - Uma leitura parada há mais de 6 minutos pode ser refeita.
3. **Rascunhos.** Cada questão vira um rascunho `OFFICIAL` ligado ao caderno, com o número e a página.
   - Passa pela mesma conferência da Captura Inteligente: transcreve sem resolver, nunca marca resposta e usa `[ilegível]` no que não dá para ler.
   - Somatório e V/F sem gabarito entram como discursiva, com as proposições no enunciado.
   - Uma página lida de novo **só substitui o rascunho que ninguém editou**: sem revisão além da importação, ainda em rascunho e sem tentativas de alunos.
4. **Figuras.** A leitura indica uma caixa para cada figura, em frações da página.
   - O recorte abre já marcado, com uma folga de 3%, porque a caixa da IA costuma cortar legendas.
   - A equipe confirma ou ajusta o recorte.
   - A figura entra no lugar do marcador `[Figura N]` no enunciado.
5. **Gabarito oficial.** A equipe cola o gabarito ou envia o PDF ou a foto dele para a LuminIA ler.
   - A leitura não grava nada: a equipe confere antes de aplicar.
   - Ao aplicar, a questão **ainda sem resposta** recebe a alternativa oficial e o gabarito fica como `OFFICIAL`.
   - A questão que já tem uma resposta diferente fica `DISPUTED`. Nada é trocado sozinho.
6. **Revisão.** O botão "Enviar para revisão" manda para a fila os rascunhos com resposta e sem figura pendente.
   - Nada chega ao aluno sem a aprovação na fila "Questões e revisão".
   - Com o caderno publicado, as páginas importadas aparecem em "Provas antigas" pela rota autenticada `GET /exam-papers/:id/pages/:n/image`.

### Teste com a IA real (08/12/2026)

A leitura foi testada na página 3 do ENEM 2024, 2º dia, caderno azul, com o `gemini-3.5-flash-lite`:
- quatro questões (94 a 97) lidas em 12 s;
- texto de apoio com a fonte, fórmulas em LaTeX, cinco alternativas e as figuras com a caixa;
- as caixas saem aproximadas, por isso o recorte é confirmado pela equipe.

### Teste no navegador (08/12/2026)

Feito com a conta admin (`admin.teste`) e o mesmo caderno, inteiro (32 páginas), mais o gabarito oficial do INEP. O teste levou às decisões e correções abaixo.

- **Quem gerencia o banco central.** O app abre o Banco Multibancas para contas do tipo admin, mas a API só aceitava membros do workspace do banco. Decisão do usuário: **conta ADMIN gerencia o banco central** sem precisar ser membro (`QuestionAccessService.isBankAdmin`). Nos outros espaços, continua valendo só o cargo.
- **Tamanho do envio.** As rotas de página, figura e leitura do gabarito entraram em `LARGE_BODY_ROUTES` (`src/common/large-bodies.ts`). Sem isso, a API recusava a página com 413.
- **LaTeX na resposta da IA.** Na página 20, a IA escreveu `\%` com uma barra só, que não é escape válido em JSON, e a leitura falhava sempre. `extractJson` agora dobra só as barras inválidas e tenta de novo (`repairInvalidEscapes`).
- **Gabarito em PDF com texto: sem IA.** Gabarito oficial em PDF tem texto. O navegador tira dele os pares "91 B" (`answerKeyFromPdfText`), só com os números do caderno. Questão com duas respostas, como inglês e espanhol lado a lado, fica para a equipe conferir. Se o texto não cobre nem metade do caderno (PDF escaneado), a leitura vai para a IA.
- **Gabarito pela IA: posições, não letras.** O Gemini bloqueava a resposta por "recitação" (`finish_reason=RECITATION`), porque copiar o quadro de um gabarito público repete um texto da internet. A IA agora devolve pares `[número, posição]`, com A=1 … E=5 e anulada=0. No teste, acertou as 90 respostas. O registro de resposta vazia passou a mostrar o motivo.
- **Aplicar o gabarito.** Com o banco remoto, as ~200 escritas de um caderno de 90 questões passavam dos 5 s padrão da transação, e tudo voltava atrás. A transação agora tem 60 s e continua sendo tudo ou nada.
- **Tela.** A página não fica mais presa em "Lendo…" se a conexão cair. Questão já publicada aparece como "mantida", não como "editada pela equipe".

O teste também revelou um problema nos dados antigos: as 79 questões ligadas ao caderno azul eram do caderno 5, com a numeração dele. Correção e números em `docs/revisao/religacao-enem-2024-d2.md`. Resultado final no azul: 90 questões ligadas, gabarito com 78 conferidas, 0 divergentes, 8 preenchidas e a 129 anulada.

### Alternativas em imagem (09/12/2026)

- O prompt (`prova-pdf-v2`) pede que cada alternativa em imagem tenha como texto só o marcador `[Figura N]`. Cada uma vira uma figura própria em `elementos_visuais`, com uma caixa justa e `"alternativa": "B"`.
- Se a IA marcar a letra na figura mas deixar o texto da alternativa vazio, o parser põe o marcador no texto. Assim a questão continua de múltipla escolha.
- Uma figura de alternativa é sempre obrigatória. Na tela da importação, o botão diz "Recortar alternativa B".
- `addFigure` (`placeFigure`) põe a imagem na alternativa que tem o marcador. Sem alternativa com o marcador, vai para o enunciado. Um novo recorte da mesma figura troca o anterior no lugar, e o recorte antigo é excluído.
- O banco não publica enquanto restar um `[Figura N]` no enunciado ou nas alternativas (`figureMarkerProblems`). Essa regra vale só para o Banco Multibancas; a Captura Inteligente não muda.
- O app desenha a alternativa com imagem ou fórmula com `AlternativeText`, em `QuestionResolution`, Minhas questões e no editor do banco. A imagem citada numa alternativa não se repete no fim do enunciado.
- Teste com a IA real na página 14 do azul de 2024: a 131 voltou como múltipla escolha, com 6 figuras (o símbolo do LED e os 5 circuitos, ligados às letras A–E).

- Refeito no azul de 2024 em 09/12. As páginas 14, 23 e 29 foram lidas de novo: 131, 161 e 174 voltaram como múltipla escolha. Foram recortadas 18 figuras (5 alternativas e 1 figura do enunciado por questão), e o gabarito foi reaplicado: 131 B, 161 B, 174 C, 0 divergentes.
- As caixas que a IA dá para as alternativas são aproximadas. Na 131, a primeira caixa pegou texto do enunciado e um pedaço da alternativa B, e cortou a bateria. Confira cada recorte antes de usar. Nas três questões, as caixas foram medidas à mão.

### Imagens em JPEG 2000 e JBIG2 (09/12/2026)

- O PDF era aberto sem `wasmUrl`. Por isso, imagens em JPEG 2000 ou JBIG2 saíam em branco na página enviada, e a IA lia a página sem elas.
- No azul de 2024, isso aconteceu nas páginas 10, 11, 16, 20 e 25: a tirinha e os vetores da 121, a tirinha da 122 e uma imagem em cada uma das outras três páginas.
- Correção: `vite.config.ts` copia `pdfjs-dist/wasm` para `/pdfjs/wasm` no build, e `src/lib/pdf-pages.ts` passa `wasmUrl`. Em desenvolvimento, o caminho é `node_modules`.
- A página 10 foi reenviada e lida de novo. As páginas 11, 16, 20 e 25 ainda têm a imagem antiga, em branco. Reenvie essas páginas antes de recortar figuras delas.
- Os recortes dos 7 rascunhos (112, 121, 127, 132, 148, 168, 169) foram feitos em 09/12. As caixas foram medidas na própria imagem da página, procurando as faixas com tinta, e não pela caixa da IA.

### Segundo teste: FUVEST 2027, 1ª fase, prova V1 (09/12/2026)

- O caderno foi criado no banco (edição FUVEST 2027 › Regular › 1ª fase › Prova V1, paper 6aa35069…) e o PDF oficial foi importado pela tela: 32 páginas e 80 de 80 questões, todas de múltipla escolha com 5 alternativas. A capa e a última página foram ignoradas como deviam.
- Gabarito da V1 aplicado: 79 conferidas, 0 divergentes, 23 anulada.
- Há 29 questões com figuras. Na 71, as 5 alternativas em imagem foram reconhecidas.
- **Problema:** na questão 21, a tabela "Técnicas de produção e organização produtiva…" e o crédito sumiram, e o enunciado ficou só com a última frase. Lendo a página de novo, a IA trouxe a tabela como figura para recortar: o resultado muda de uma leitura para outra. Comparando o texto do PDF com o das questões, só a página 9 perdeu conteúdo (27% das palavras).
- Problemas menores: a figura da 13 veio sem caixa; na 20, o crédito da Folha saiu duplicado; os nomes de disciplina variam ("Português" e "Língua Portuguesa", "Inglês" e "Língua Inglesa").

### Conferência do texto e disciplinas (11/12/2026)

- **Texto de fora da leitura.** Ao ler cada página, a API compara o texto do PDF com o das questões lidas, mais as da página anterior, que podem continuar nesta. Palavras que aparecem em metade ou mais das páginas (cabeçalho e rodapé) não contam.
- Se 15% ou mais da página ficar de fora, com pelo menos 15 palavras, as questões ganham o aviso e vão para "conferir leitura". O cartão da página mostra o aviso em vermelho (`coverageWarning`), e o resultado fica em `readJson.coverage`.
- Calibração nas duas provas reais: só a página 9 da FUVEST, com a tabela que sumiu, passou do limite (50%). Todas as outras páginas do ENEM azul e da FUVEST ficaram em 5% ou menos. O aviso foi confirmado na tela em 11/12.
- **Disciplina com nome único.** O rascunho usa `normalizeSubject` (`simulations/question-ocr.ts`): "Português" vira "Língua Portuguesa", "Língua Inglesa" vira "Inglês", e assim por diante. Disciplina fora da lista fica como a IA escreveu. As questões 1, 2, 52 e 53 da FUVEST foram corrigidas pelo editor do banco.

### Importação automática e recorte automático (11/12/2026)

- **Importar tudo.** Na etapa 1, com o PDF e, se quiser, o gabarito oficial (PDF ou foto), um botão faz o resto em sequência:
  - envia as páginas;
  - lê as páginas;
  - recorta as figuras;
  - aplica o gabarito;
  - publica as questões sem pendência.
- O resumo diz o que ficou para a equipe e por quê. Se parar no meio, clicar de novo continua de onde parou.
- **Sem pendência** (`readyToPublish`, em `lib/exam-auto-import.ts`):
  - resposta oficial sem divergência;
  - todas as figuras recortadas;
  - nenhum aviso da leitura;
  - página sem aviso de texto de fora.
- A publicação passa por revisão e depois publicada, com histórico, e a API ainda confere as regras de publicação. A que a API recusar fica em revisão, com o motivo.
- **Recorte automático** (`lib/auto-crop.ts`, testes em `test/recorte-automatico.check.ts`). A caixa da IA é só o ponto de partida. A figura é o bloco de tinta, separado por faixa branca, que cai dentro da caixa. Para isso:
  - as linhas do texto que as questões da página já transcreveram viram branco. As posições vêm do PDF: as palavras soltas viram linhas, e a comparação é por palavras, por causa da hifenização;
  - o número da questão e a faixa decorativa ao lado dele também viram branco;
  - o fio que separa as colunas não conta como tinta;
  - a tinta colada logo acima ou abaixo da figura (legenda das cores, rótulo do eixo) entra, até a caixa de outra figura e até 2,3× a altura sugerida;
  - quando o ajuste não fica claro, a figura vai para recorte manual. Nas alternativas em imagem a exigência é maior, porque as caixas vêm em grade e uma pega a vizinha.
  - Também há o botão "Recortar N figura(s) automaticamente" na etapa 3.
- **Limite da API.** São 100 pedidos por minuto. No 429 e no 5xx (transação do banco que expirou), a etapa automática espera e tenta de novo.
- **Ajustes no status:**
  - o aviso "recorte a figura" sai quando as figuras estão recortadas;
  - figura com marcador no texto conta como pendente, mesmo a que a leitura marcou como não necessária;
  - marcador sem figura registrada vira figura pendente sem caixa. Isso acontece com texto de apoio repetido em várias questões, como na FUVEST 65 e 66.
- **Resultado nas duas provas:**
  - FUVEST 2027 V1: 35 figuras.
    - 26 recortadas pelo automático e conferidas uma a uma; 10 à mão (22, 44, 46 e as cinco alternativas da 71).
    - A 66 recebeu a mesma figura da 65.
    - 79 de 80 publicadas. Em 18/12, a 21 recebeu a tabela e o crédito da página 9, copiados do PDF oficial, e foi publicada. A 23, anulada pela FUVEST, foi arquivada com nota.
    - A 20 tinha o crédito duplicado, já corrigido.
  - Azul 2024: 87 de 90 publicadas, com a 148 D corrigida.
    - Ficam a 121 (alternativas marcadas como cortadas), a 127 (observação da leitura) e a 129 (sem resposta).
- **Não testado de ponta a ponta:** o botão "Importar tudo" numa prova nova. Cada etapa foi testada separada: envio e leitura já existiam; recorte e publicação foram testados aqui; a leitura do gabarito foi só movida de lugar.

## Parte 2: questões geradas pela LuminIA

Caminho: **Banco Multibancas → "Gerar com a LuminIA"**.

1. **Assuntos mais cobrados.** A tela conta as questões oficiais do exame nos últimos 3, 5 ou 10 anos, por disciplina e por assunto (`GET /exam-bank/series/:id/trends`). A contagem cresce com as provas importadas.
2. **Geração.** A equipe escolhe a disciplina, o assunto (opcional), a dificuldade e a quantidade, de 1 a 5.
   - Até 3 questões reais do exame entram no pedido, **só como referência de estilo**.
   - O pedido manda não copiar nem parafrasear essas questões.
   - Também proíbe citar autores, livros ou sites reais e apresentar a questão como previsão.
3. **Conferências.** Cada questão gerada precisa passar por todas antes de ser publicada:
   - formato: enunciado, alternativas no mesmo número que o exame usa, uma correta e a resolução;
   - nenhuma menção a "previsão" ou "vai cair";
   - **segunda leitura:** outra chamada resolve a questão sem o gabarito e precisa chegar à mesma alternativa, sem apontar defeito e com confiança de pelo menos 0,7;
   - **semelhança:** comparação com as questões oficiais da disciplina e com as já geradas (trigramas de palavras, Jaccard), recusada a partir de 0,35;
   - a mesma regra de publicação do banco (`publishProblems`).
4. **Publicação.** A questão que passa é gravada com origem `GENERATED`, `sourceName` "LuminIA", sem edição nem caderno, e publicada.
   - Os metadados guardam o exame de estilo, os modelos, a confiança, a semelhança máxima e as questões usadas como exemplo.
   - O histórico registra a publicação com o motivo.
   - A que não passa é descartada e aparece na tela com o motivo.

## Custo da IA

Duas funções novas aparecem no relatório de custo: `EXAM_IMPORT` (leitura das páginas e do gabarito) e `QUESTION_GENERATION` (geração e segunda leitura). Elas não contam na cota do plano do aluno, porque só a equipe usa.

## API

| Rota | O que faz |
| --- | --- |
| `GET /exam-bank/papers/:id/import` | Situação: páginas, questões encontradas, figuras e gabarito. |
| `POST /exam-bank/papers/:id/import` | Começa a importação: número de páginas, link oficial, nome do arquivo. |
| `PUT /exam-bank/papers/:id/pages/:n` | Imagem (JPEG) e texto de uma página. |
| `GET /exam-bank/papers/:id/pages/:n/image` | Imagem da página, para a equipe. |
| `POST /exam-bank/papers/:id/pages/:n/read` | A LuminIA lê a página e grava os rascunhos. |
| `POST /exam-bank/papers/:id/questions/:number/figures` | Figura recortada: entra no lugar de `[Figura N]`. |
| `POST /exam-bank/papers/:id/answer-key/read` | Lê o gabarito em imagem, até 3 páginas. Não grava. |
| `POST /exam-bank/papers/:id/answer-key` | Já existia: aplica o gabarito e agora também preenche a resposta que faltava (`filled`). |
| `GET /exam-bank/series/:id/trends?years=5` | Assuntos mais cobrados. |
| `POST /exam-bank/generate` | Gera, confere e publica. |
| `GET /exam-papers/:id/pages/:n/image` | Página importada de prova publicada, para quem está logado. |

## Código

- Backend: `lumina-backend/src/questions/exam-import/`.
  - `exam-page-schema.ts`: pedido e conferência da leitura de página e do gabarito.
  - `question-generation.schema.ts`: assuntos, pedido, conferência e motivos de recusa.
  - Os serviços e o controller ficam na mesma pasta.
- Migration `20261210120000_importacao_provas`: só acrescenta `read_status`, `read_error`, `read_json` e `read_at` em `exam_paper_pages`. Aplicada em 08/12/2026.
- App:
  - `pages/ExamImport.tsx`;
  - `components/exam-bank/QuestionGenerator.tsx`;
  - `lib/exam-import.ts`, com as regras testadas em `test/importacao-provas.check.ts`;
  - `lib/auto-crop.ts` (recorte automático, sem DOM), testado em `test/recorte-automatico.check.ts`;
  - `lib/exam-auto-import.ts` (recortar, ler gabarito e publicar as prontas);
  - `lib/pdf-pages.ts`, que carrega o pdfjs só nessa tela.

## Abastecimento de 19 a 22/12/2026

Provas de 2020 em diante de ENEM, FUVEST, UERJ, UECE, ITA e IME, com o gabarito oficial (Unicamp e Unesp estão mais abaixo). Os números por ano estão em [VESTIBULARES_PROXIMOS.md](VESTIBULARES_PROXIMOS.md). Os PDFs ficam fora do repositório, em `C:\LUMINA-dados\vestibulares`, por banca, ano, prova e gabarito.

Regras seguidas:

- Só publica depois de comparar com o PDF e aplicar o gabarito oficial definitivo.
- Anulada, ou com duas respostas aceitas, não é publicada: o banco só admite uma alternativa correta.
- Fora do ENEM, a nota de publicação cita banca, ano, fase e link da fonte.
- O que é figura na prova entra como imagem, inclusive nas alternativas.

### O que a leitura automática erra

Estes erros passaram pela conferência do sistema e só apareceram na comparação com o PDF:

- falta a frase final com o comando, ou a fonte do texto;
- as alternativas se repetem dentro do enunciado;
- alternativas em duas colunas são lidas na ordem errada (A, D, B, E, C);
- a página de espanhol sobrescreve as questões 1 a 5 de inglês;
- questões do fim da prova não são criadas;
- palavras partidas ou com letras espaçadas, vindas do texto do PDF;
- fórmulas quebradas: `\text`, `\frac` e `\rightarrow` viram tabulação ou quebra de linha, e o aluno vê o código. Em 22/12 foram achadas e corrigidas 37 questões com fórmula, tabela ou alternativa defeituosa;
- duas alternativas iguais por erro de leitura (ENEM 2024, questão 180, corrigida).

### Melhorias para o importador

- Recusar a publicação quando uma fórmula não abre no KaTeX, quando há duas alternativas iguais ou quando falta o comando.
- Comparar o enunciado com o texto do PDF e listar o que ficou de fora.
- Aceitar mais de uma alternativa correta e mostrar questão anulada.
- `figureMarkerProblems` confunde a descrição "Figura N" de uma imagem já recortada com marcador pendente.
- `addFigure` deixa a imagem antiga sem dono quando a figura é trocada.
- Tabela periódica: provas de química contam com a que vem impressa, e o app não mostra nenhuma.

### Unicamp e Unesp (22/12/2026)

- **1ª fase de 2020 a 2027**, 22 cadernos: Unicamp com 4 alternativas (90 questões em 2020 e 72 nos outros anos), Unesp com 5 (90 questões). Na Unesp de 2021 e 2022 são dois cadernos por ano (biológicas; exatas e humanidades); de 2024 a 2026, o de verão e o de meio de ano. Na Unicamp de 2021, os dois dias.
- **Sem leitura por IA.** Texto, figuras e fórmulas saíram do próprio PDF e foram corrigidos prova por prova contra a página. Só rascunhos antigos da Unicamp 2027 e 2021 vinham da IA, e foram refeitos.
- **Fontes.** Unicamp: site da Comvest (o gabarito de 2023 veio da prova comentada oficial). Unesp: o site da Vunesp recusa acesso automático, então os PDFs originais vieram de cópias publicadas pelo Curso Objetivo, Vestibulando Web e Estratégia, e parte de 2022 do site da Unesp. O link usado fica na nota de publicação de cada questão.
- **Anuladas pela Comvest**, em rascunho: 2021 2º dia (48), 2022 (42), 2023 (23) e 2025 (53).
- **Conferência final (23/12):** 1.832 publicadas; resposta de todas igual à do gabarito oficial; 1.914 fórmulas abrem; 1.151 figuras gravadas; nenhuma repetida.

O que ainda deu trabalho, além da lista acima:

- crédito impresso na vertical, ao lado da foto, entra no recorte; ele vira texto;
- eixos e rótulos de gráfico vêm como texto solto, e a imagem sai sem eles;
- a última alternativa que continua na página seguinte cai no enunciado da próxima questão;
- "Texto comum às questões x e y" precisa ir para cada questão, sem o número delas.

### UECE e UERJ, o que faltava (23 e 24/12/2026)

- **UECE, 1ª fase:** 2020.1, 2020.2, 2021.1, 2022.1, 2022.2, 2026.2 e 2027.1, com espanhol e francês. **UERJ 2026:** 1º Exame de Qualificação. O gabarito usado é o da DSEA/UERJ emitido no dia da prova (08/06/2025), já com a 38 anulada; não achamos versão posterior.
- **UECE, 2ª fase:** 13 edições, de 2020.1 a 2026.2, 116 cadernos objetivos por matéria, 3.100 questões: 3.054 publicadas e 46 anuladas, em rascunho. Os PDFs de 2026.2 vêm da cópia pública do Colégio Farias Brito (a área da CEV exige login) e o gabarito é o definitivo, do Comunicado 189/2026-CEV; em Física e Química o caderno é o do gabarito 3, nos demais o 1. Cada caderno é uma prova própria (`2023.1 · 2ª fase · Biologia`).
- **Conferência final:** resposta de todas igual à do gabarito oficial; fórmulas abrem no KaTeX; 473 figuras da UECE e da UERJ gravadas; nenhuma repetida.
- **Profundidade da leitura na 2ª fase:** exatas foram lidas por inteiro, e línguas também, de 2023.1 em diante. Em Filosofia, Sociologia, Geografia e História, e em línguas e português de 2020.1 a 2022.2, cada palavra foi comparada com o PDF por script e a leitura questão a questão foi do começo e do fim de cada questão.
- **Alternativas iguais no original:** 5 questões saíram da banca com duas alternativas idênticas (2023.1 Geo/Hist 32; 2023.2 Geo/Hist 5; 2024.1 Fís/Quím 16; 2024.2 Inglês 19; 2026.1 Português 9). Nenhuma delas é a correta; ficaram como na prova.
- **Hífen no fim da linha:** no PDF ele vem como U+FFFE e sumia de palavras compostas ("bemestar"). Foram corrigidas 32 questões já publicadas de UECE, Unicamp, Unesp e ITA.
- **`R$` antes de fórmula:** o app lê como dinheiro. Escrever `$\frac{R\sqrt{2}}{2}$`, com o R dentro da fórmula.

## ENEM 2026 (25/12/2026)

- **Fonte:** Inep, Caderno 1 Azul (1º dia) e Caderno 7 Azul (2º dia), com os gabaritos dos mesmos cadernos. São 90 questões por dia, mais as 5 de espanhol em caderno separado, como nos outros anos.
- **Resultado:** 184 publicadas. A 159 (Matemática) foi anulada pelo Inep e ficou em rascunho.
- **Leitura:** pelo texto do próprio PDF, sem IA; cada questão foi comparada com a página. Fórmulas, índices e letras gregas foram refeitos, porque o PDF usa fontes de símbolo que o texto perde.
- **Figuras:** 79 imagens, 15 delas em alternativas (97, 172 e 180). Os quadros de dados viraram tabela.
- **Textos compartilhados:** as questões 9 a 13 e 46 a 50 levam o texto-base com as linhas numeradas, porque os enunciados citam as linhas.
- **Quebra de linha na tela:** o app juntava as linhas de cada parágrafo, então poemas e linhas numeradas de todo o banco apareciam corridos (cerca de 1.800 questões com versos e 1.360 com linhas numeradas). O texto no banco estava certo; a correção foi só na exibição do enunciado.

## ENEM PPL e reaplicação, 2020 a 2025 (25/12/2026)

- **Fonte:** Inep, Caderno 1 Azul (1º dia) e Caderno 7 Azul (2º dia) de cada ano, com os gabaritos dos mesmos cadernos. Em 2025 há também a aplicação de Belém, Ananindeua e Marituba.
- **Resultado:** 7 edições e 1.293 publicadas. Duas foram anuladas pelo Inep e ficaram em rascunho: 2020, questão 96, e 2021, questão 34 (falta um trecho no enunciado impresso).
- **No banco:** cada edição é uma aplicação própria ("PPL" ou "Belém") dentro do ENEM do mesmo ano, então o filtro por ano traz o regular e o PPL juntos.
- **Leitura:** pelo texto do próprio PDF, sem IA; figuras, tabelas e fórmulas foram conferidas com a página. A resposta de cada questão foi comparada com o gabarito oficial depois de gravada.
- **PDF de 2021:** a tabela de caracteres das fontes vem errada e o texto copiado sai ilegível. A leitura foi feita numa cópia com a tabela refeita a partir do código de cada letra; o PDF original não foi alterado.
- **Erros da própria prova** ("Dispoível", "attempt to and fault", altura de "1,45 cm") ficaram como no original.

## Pendente

- Teste no navegador da geração de questões ("Gerar com a LuminIA").
- Professores parceiros (`PARTNER`): ficam para uma etapa seguinte.

## Segundas fases discursivas (situação em 26/12/2026)

Regra: só entra questão com resposta esperada **da própria banca**. Correção de cursinho não serve de gabarito.

| Banca | Resposta esperada oficial | Situação |
|---|---|---|
| Unicamp | Provas comentadas de 2020 a 2026 e "Respostas esperadas" de 2027 (comvest.unicamp.br, `vest2027/F2/resp_esperadas`) | 2026 e 2027 **publicadas em 25/12**: 50 questões e 100 itens em cada ano. 2024 e 2025 **publicadas em 25/12**: 55 questões e 110 itens em cada ano. 2023 **publicada em 26/12**: 52 questões e 104 itens. 2022 **publicada em 26/12**: 53 questões e 106 itens. 2021 em rascunho: 50 questões e 100 itens. 2020 reunida, por cadastrar |
| UERJ | Padrões de resposta por matéria: 2020, 2024, 2025, 2026 e 2027 (vestibular.uerj.br). De 2021 a 2023 a prova foi única | Reunidas, por cadastrar |
| Fuvest | Respostas ou abordagens esperadas de 2023 a 2027. De 2020 a 2022 não achadas | Reunidas, por cadastrar. O arquivo de 2027 veio de cópia: conferir com fuvest.br |
| Unesp, ITA e IME | Não achadas (só correções de cursinhos) | Não cadastrar sem fonte oficial |

- **Formato:** cada questão é `COMPOSITE`, com o texto-base na questão-mãe e um subitem `DISCURSIVE` por item (a, b), com a resposta esperada em `answerData.expected`. As figuras ficam na questão-mãe, inclusive as da resposta.
- **Questões comuns:** no 2º dia da Unicamp 2026 os cadernos repetem questões. Elas foram cadastradas uma vez, no caderno de Biológicas; o de Exatas tem só as próprias (7 a 13) e o de Humanas também (4 a 18). Em 2027 é igual: Exatas tem 7 a 13, e Humanas, 3, 4 e 6 a 18 (a 5 de Humanas é a 3 de Biológicas). Em 2025, Exatas tem 7 a 14 e Humanas, 4 a 20. Em 2024 é igual a 2025. Em 2023, Exatas tem 9 a 14, e Humanas, 1 a 4 e 9 a 20 (as 5 a 8 de Humanas são as 1, 5, 7 e 8 de Biológicas). Em 2022, Exatas tem 11 a 16, e Humanas, 6, 7, 9 e 11 a 22 (as 6, 7 e 9 de Matemática têm versão própria em Humanas). Em 2021, as questões 1 a 10 do 2º dia são iguais para todos e têm caderno próprio; Exatas tem só a Física (11 a 16), porque a Química (17 a 22) é a mesma de Biológicas, e Humanas, 11 a 22.
- **Correções sobre o texto da Comvest (2026), conferidas pela conta ou pela figura da própria resposta:** Biológicas 6b, produto no lugar de soma dos logaritmos; Exatas 13b, ângulo de 30° na interface 2 (o texto dizia 60°); unidades e erros de digitação evidentes. A fórmula que falta no enunciado de Exatas 8b veio do caderno original. Em Biológicas 2b, a palavra que falta na resposta oficial está marcada com [...].
- **Correções sobre o texto da Comvest (2027), conferidas do mesmo jeito:** Biológicas 5a, cm² (o texto dizia cm³); 5b, 15/8 (dizia 15/9); 12a, 25,8% (dizia 26,8%); Exatas 13a, a massa convertida é a inicial menos a final (a conta estava com o sinal trocado; o resultado é o mesmo). As marcas de pontuação "(1,0)" saíram das respostas, e erros de digitação evidentes foram corrigidos.
- **Correções sobre o texto da Comvest (2025), conferidas do mesmo jeito:** Biológicas 3b, a soma do caminho AGEFNCL é 1,5 + 1,3 + 2,7 + 1,5 + 1,0 = 8,0 (o texto dizia 8,2 e trazia uma parcela a mais; o menor caminho, 7,4 km, não muda); 5b, o primeiro valor de c é 4 (dizia 6 duas vezes); Exatas 13a, a última conta estava ilegível (1.440/720 = 2 m); 14b, a distância da imagem é p′ (dizia p); Humanas 5a, a média de Laura é 5,33 (dizia 5,34). Unidades e erros de digitação evidentes também foram corrigidos.
- **Texto da banca mantido, com nota de correção da LUMINA no fim da resposta (2025), por decisão do usuário:** Humanas 16b põe o Haiti no contato das placas do Caribe e de Cocos (é Caribe e Norte-Americana) e a resposta termina cortada, marcada com [...]; 17b chama de "contrários" os defensores do Marco Temporal; 19b data o Conselho do Ártico de 1991 (o enunciado diz 1996).
- **2024, com nota da LUMINA na resposta:** Biológicas 3a (turmas A e D, fração 89/20, vencedora Chapa 1), 6b (100π/8), 19b (o que sobe no gráfico é o cálcio livre); Humanas 5b (b = −3). Corrigidos no texto: Biológicas 4 (sinais e letras), Exatas 12 e 13 (um ângulo e uma unidade), Exatas 14 (unidade da velocidade) e erros de digitação.
- **2023, com nota da LUMINA na resposta:** 1º dia 8b (as medidas estão no texto A); Biológicas 2b (faltou o 3 em 3 − q), 3b (S = 1/2), 6b (a resposta para antes do resultado final), 8b (data do governo citado), 15b (força do HPO₄²⁻), 19b (figura trocada no PDF da Comvest e posição das tirosinas); Exatas 10a (centro de curvatura), 13a (sinal da gravidade); Humanas 9a (posição dos EUA sobre Taiwan). Corrigidos no texto: Biológicas 5 (fórmulas com logaritmo corrompidas no PDF), Exatas 13a (expressão da posição horizontal), Humanas 2b (z = 15, o texto dizia x) e 4a (sinal do vértice), além de erros de digitação.
- **2022, com nota da LUMINA na resposta:** 1º dia 8a (ano da chacina de Costa Barros); Biológicas 3a (unidade, µm²/s), 8a (o "log₂" some no PDF e o sinal de x₀ está trocado), 9a (divisor x + 1 e discriminante menor que zero), 17b (parcela de energia renovável), 19b (80% são de 0 a 10% de pureza), 20b (carbono negativo é a Fonte 2); Exatas 11a (a banca usou π ≃ 3); Humanas 9b (Engenharias em 20%). Corrigidos no texto: 1º dia 4b (nome da personagem), Biológicas 12 (10 µm), Humanas 17b (o PDF traz "situadas na o Andina"; ficou "na Região Andina") e 18a (ZCAS), além de erros de digitação.
- **2021 (rascunho), com nota da LUMINA na resposta:** comum do 2º dia 9b (a banca chama de A e B os pontos F e G do enunciado); Biológicas 18a (falta escrever a parcela do C₅₊ na soma; o resultado está certo); Humanas 13b (o "Código Civil de 1891" do enunciado é a Constituição de 1891; o Código Civil é de 1916). Completados pela prova original, porque faltam na versão comentada: comum do 2º dia 3 (gráfico), Exatas 13b (a massa da bola, 0,4 kg) e trechos de Humanas 19 e 22. Exatas 12 não tem texto-base: ganhou a frase "Responda aos itens a seguir.", como em 2023 e 2024. Erros de digitação foram corrigidos.
- **Publicação:** o código da discursiva está no ar desde 25/12 (PR #86). Depois de publicar, as 100 questões passaram pela visão do aluno: nenhuma mostra a resposta esperada nem a figura dela antes da hora. No subitem aberto sozinho (caderno de erros e revisão), a figura da resposta aparecia junto do texto-base; a correção (PR #87, no ar em 25/12) tira de lá as imagens da resposta e as dos outros itens.
