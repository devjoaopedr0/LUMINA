# Provas anteriores (item 19)

Acervo de provas por vestibular e ano, com páginas, questões mapeadas,
comparação entre edições e atalhos de estudo. Esta nota cobre a **navegação
por páginas** entregue em 05/11/2026.

## Fluxo

1. **Lista** (`/app/provas-anteriores`): mostra as provas publicadas, o status,
   os anexos disponíveis (PDF, gabarito, caderno) e o botão para abrir.
2. **Prova**: exibe as páginas em miniatura, a lista de questões mapeadas e a
   comparação com outra edição do mesmo vestibular.
3. **Página**: mostra a imagem em tamanho de leitura, a posição (`2 de 4`),
   os botões **Anterior** / **Próxima** e as questões mapeadas naquela página.
   O texto extraído, quando existe, continua disponível em “Ver texto extraído
   da página”.

Na lista de questões, o número da página (`pág. 3`) é um atalho: abre
diretamente a página correspondente. Quando a questão aponta para uma página
que não está no acervo, o texto fica simples e não vira link.

## Regra de navegação

A ordem vem das páginas devolvidas pelo backend (`pageNumber` crescente). As
funções de apoio ficam em `src/lib/exam-paper-navigation.ts` e são puras:

- `pageByNumber`: encontra a página pelo número;
- `adjacentPage`: devolve a anterior/próxima, ou `null` nos limites;
- `pagePosition`: devolve a posição legível em base 1;
- `questionsOnPage`: filtra as questões da página preservando a ordem.

Elas existem para que a navegação não dependa do estado do componente e para
que os limites (primeira/última página, página inexistente, prova sem
questões) sejam testáveis sem navegador.

## Arquivos

- Página: `lumina-app/src/pages/PastExams.tsx`
- Navegação pura: `lumina-app/src/lib/exam-paper-navigation.ts`
- Check: `lumina-app/test/provas-anteriores.check.ts` (incluído em `npm test`)
- Tipos da API: `ExamPaper`, `ExamPaperPage` e `ExamPaperQuestion` em
  `lumina-app/src/lib/api.ts`
- Backend: `GET /exam-papers`, `GET /exam-papers/:id/pages` e
  `GET /exam-papers/:id/questions` em `question-catalog.controller.ts`

## PDF embutido e importação em lote (13/11/2026)

### Importação em lote dos cadernos do INEP
- Na página, a administração vê o painel **Importar cadernos do ENEM**: uma linha por caderno, `ano; dia; URL da prova; URL do gabarito` (só PDFs de `https://download.inep.gov.br/`).
- Para cada caderno, `POST /exam-papers/import/enem`:
  1. importa as questões no banco central, pelo mesmo pipeline do importador do ENEM (sem duplicar as que já existem);
  2. cria ou atualiza a prova no acervo, com o PDF, o gabarito oficial, o total de páginas, o dia e a cor do caderno lida do gabarito. A edição fica, por exemplo, `D2-AZUL`;
  3. refaz o vínculo questão → página (a página onde cada questão começa no PDF).
- Um caderno que falha não interrompe os outros; o relatório diz o resultado de cada um.
- Quem importa: a administração da plataforma (`ADMIN`) ou quem tem o cargo de gestor do banco de questões. As duas coisas são separadas no app: o admin não recebe o cargo do banco automaticamente, e o "admin" do seed (`admin@lumina.app`) é um aluno com esse cargo. O painel na tela aparece só para `ADMIN`.
- Migration `20261113120000_exam_paper_edition`: a prova passa a ser única por `(prova, ano, edição)`, para caber os dois dias do ENEM no mesmo ano.

### Visualizador de PDF embutido
- "Ver a prova aqui" abre o PDF dentro da página, com Anterior/Próxima e campo de página (`de 32`).
- Na lista de questões, "pág. N" abre o visualizador direto na página da questão.
- O PDF vem do backend (`GET /exam-papers/:id/pdf`): o navegador não baixa direto do INEP (sem CORS e com cadeia de certificados incompleta). O backend busca uma vez, guarda em `.cache/exam-pdfs/` e serve daí. Exige login, só prova publicada (rascunho só para admin), só PDF do INEP, e `Cache-Control: no-store` para o navegador não guardar a resposta.
- O link "PDF oficial do INEP" continua disponível.

### Resolver a questão a partir da prova
- Cada questão da lista tem o botão **Resolver**, que abre `/app/questoes?questionId=…`. O banco de questões mostra essa questão destacada no topo, com a resolução, as dicas e a LuminIA.
- A comparação entre edições agora vale entre anos diferentes do mesmo vestibular (o ENEM tem um registro de prova por ano; a regra passou a ser o nome).

### Validação real (13/11/2026)
- Importação do ENEM 2024, 2º dia (caderno 7): 52 s; edição `D2-AZUL`; 32 páginas; 71 questões já existiam, 4 novas, 15 puladas por depender de imagem; **79 questões ligadas às páginas**.
- PDF pelo backend: 5,2 MB; 11 s na primeira vez e 1,7 s pelo cache. Sem login, 401.
- Na tela, "pág. 16" da Questão 136 abriu o visualizador na página 16 de 32, e o "Resolver" aponta para a questão no banco.
- **Não conferido na tela:** a questão destacada no topo do banco ao abrir pelo "Resolver" (a sessão do navegador caiu durante o teste).

## Limites atuais

- Só o ENEM (INEP) é importado em lote; outras bancas exigem mapear o formato do PDF e avaliar os direitos de reprodução.
- As 15 questões com figura ficam fora do banco (o importador não extrai imagens), mas continuam visíveis no PDF.
- A comparação automática entre edições continua medindo só questões repetidas.

## Acervo por vestibular e ano (27/12/2026)

- A lista tem um botão por vestibular e agrupa as provas por ano. O título usa a edição por extenso (`UECE 2025.1 · 2ª fase · Biologia`).
- A API devolve só o que a tela usa: `hasAnswerKey`, `totalPages`, `day` e `embeddedPdf`. O gabarito e os dados internos da importação não saem mais na lista.
- Questões anuladas ou em rascunho não aparecem na lista de questões da prova.
- PDFs do INEP abrem dentro da página; os das outras bancas abrem no site de origem.
- Só aparecem cadernos com `status = PUBLISHED`. Publicar as questões não publica o caderno: são duas situações separadas.

## Links da prova e do gabarito (31/12/2026)

- Cada prova da lista mostra **Prova em PDF** e o gabarito, no site de origem. Quando o link não é da própria banca, a tela diz "cópia em …".
- Os PDFs não ficam no repositório nem são hospedados pela LUMINA.
- `lumina-backend/src/questions/exam-paper-sources.ts` guarda os gabaritos de cada prova e a correção de 5 links que não abriam a prova certa (ENEM PPL 2011, 2017 e 2018). Nada disso muda o banco.
- Cada link foi aberto e comparado com o arquivo usado na importação; as respostas dos gabaritos objetivos foram comparadas com as do banco.
- **Sem gabarito em PDF:** ENEM PPL 2010 e 2011 (o INEP não publica na página de provas) e UERJ 2026, 1º exame (o link oficial saiu do ar).
- **Prova só em cópia:** UECE 2026.2 (as duas fases) e 2027.1, UERJ 2026 (1º exame) e UNESP 2020 a 2027, menos a de Exatas e Humanas de 2022.
- **UECE com gabarito preliminar:** 2020.1, 2020.2 e a 2ª fase de 2025.1. Em 2023.1 e 2025.2 (1ª fase), a tela mostra o preliminar e o comunicado com as mudanças após recursos.
