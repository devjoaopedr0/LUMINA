# Quadro branco do aluno

Implementado em 07/12/2026 (item 63 de `FUNCIONALIDADES_GERAIS.txt`).

O aluno desenha, escreve e monta o raciocínio num quadro interativo:

- **ao resolver uma questão**: botão "Quadro" na linha de ações da questão. O painel abre na lateral; no celular, abre por baixo, em tela cheia;
- **ao assistir a uma videoaula**: o vídeo toca dentro da Lumina (player do YouTube, domínio `youtube-nocookie.com`) com o quadro ao lado. O aluno não sai da aula.

Depois ele consulta tudo em **Minhas anotações** (`/app/anotacoes`, só para alunos).

## Ferramentas

O quadro usa o [Excalidraw](https://github.com/excalidraw/excalidraw) 0.18.1, sob licença MIT. Ele traz:

- lápis, borracha, cores, espessura do traço, texto e formas;
- desfazer e refazer, limpar, zoom e deslocamento;
- tela de toque e caneta.

A interface fica em português.

Ficam desligados:

- **imagens**: o desenho fica leve e não guardamos arquivos enviados;
- **abrir e salvar arquivo local e trocar o tema**: o salvamento é do servidor.

O aluno pode exportar o quadro como imagem.

O Excalidraw carrega sob demanda, num pedaço separado do app (`ExcalidrawCanvas-*.js`). Quem não abre o quadro não baixa o editor.

As fontes ficam no próprio site, em `/excalidraw/fonts/`, copiadas no build pelo plugin `excalidrawFonts()` do `vite.config.ts`. A fonte Xiaolai, usada para chinês, japonês e coreano, fica de fora.

## Questão e tentativa

O quadro é **um por questão por aluno** (único em `user_id, question_id`). Quando o aluno responde, a resposta da API passa a trazer `attemptId`. O quadro guarda a última tentativa, e a lista de anotações mostra se ela foi certa ou errada.

## Videoaula e momentos

Funciona assim:

- O quadro do vídeo é **um por vídeo por aluno** (único em `user_id, video_id`).
- "Marcar momento" grava o segundo atual do vídeo com uma descrição opcional (no máximo 160 caracteres e 200 momentos).
- Clicar num momento leva o vídeo até ali.
- Marcar o mesmo segundo de novo renomeia o momento em vez de repetir.

## Salvamento

O quadro salva sozinho, 1,5 s depois do último traço. O estado aparece acima do quadro: "Salvando…", "Salvo" ou "Não foi possível salvar".

1. **Sem conexão**: o desenho fica num rascunho local (`localStorage`, chave `lumina:quadro:q:<id>` ou `lumina:quadro:v:<id>`). O quadro tenta de novo quando a conexão volta, e o botão "Tentar de novo" também envia. Ao abrir o quadro, o rascunho local mais novo que o do servidor é usado.
2. **Dois aparelhos**: cada gravação envia a versão em que se baseou (`baseVersion`). Se o servidor tiver uma mais nova, responde **409**, e o aluno escolhe entre "Abrir a versão salva" e "Manter a deste aparelho".
3. **Limites**:
   - até 1,5 MB e 5.000 elementos por quadro;
   - elementos apagados e imagens são descartados;
   - do estado da tela só ficam o fundo, o zoom, a posição e a grade.

## API

Todas as rotas exigem login e só enxergam os quadros do próprio usuário.

| Método | Rota | Uso |
| --- | --- | --- |
| GET | `/whiteboards` | Lista do aluno (resumo, sem o desenho), mais recente primeiro |
| GET | `/whiteboards/target?kind=QUESTION&questionId=` ou `?kind=VIDEO&videoId=` | O quadro daquela questão ou vídeo; `{ note: null }` se não existir |
| GET | `/whiteboards/:id` | Um quadro completo |
| PUT | `/whiteboards` | Cria ou atualiza (`kind`, alvo, `scene`, `baseVersion`, `timestamps`, `title`, `topicId`, `attemptId`) |
| DELETE | `/whiteboards/:id` | Apaga (204) |

No servidor, para questões:

- confere se o aluno pode usar a questão (as mesmas regras do banco);
- confere se a tentativa é dele e daquela questão.

## Banco

A tabela `whiteboard_notes` e o enum `whiteboard_kind` vêm da migration `20261207130000_whiteboard_notes`. Os vínculos:

- o quadro some junto com o usuário ou a questão;
- se a tentativa for apagada, o quadro fica e perde só o vínculo.

A tabela está no export e na exclusão de conta da LGPD (`privacy/account-data.ts`).

## Testes

- Backend: `src/whiteboards/whiteboards.spec.ts`. Cobre limpeza da cena, limites, filtro pelo dono, conflito de versão, tentativa de outro aluno e acesso à questão.
- Frontend: `test/quadro-branco.check.ts` (momentos, rascunho local, cena enviada, lista) e `test/menu-lateral.check.ts` (só aluno acessa `/app/anotacoes`).
