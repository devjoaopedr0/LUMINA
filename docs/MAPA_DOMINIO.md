# Mapa de domínio (item 30)

Entrega de 06/11/2026. A página `/app/dominio` transforma o domínio já
registrado por tópico em uma leitura visual por matéria e assunto, com estados,
mapa de calor, filtros e atalho para praticar.

## O que o aluno vê

- **Resumo:** assuntos mapeados, dominados, quantos pedem atenção e quantos têm
  revisão pendente.
- **Filtros:** matéria, estado, busca por assunto (sem diferenciar maiúsculas ou
  acentos) e "só revisão pendente".
- **Mapa de calor:** cada assunto é um quadrado colorido pelo `masteryScore`
  (0–100). O número, o percentual de acerto e a próxima revisão continuam
  visíveis, então a cor não é a única informação.
- **Agrupamento por matéria:** a matéria mostra média, quantidade de assuntos e
  quantos estão com revisão pendente. O selo da matéria usa a faixa que mais
  aparece no recorte.
- **Atalho de prática:** clicar no assunto abre o banco de questões já filtrado
  por `subjectId` e `topicId`.
- **Estados vazios:** sem domínio registrado, a página explica que o mapa nasce
  das respostas e oferece banco de questões, simulado e cronograma.

## De onde vêm os dados

O mapa consome o endpoint já existente:

```http
GET /users/me/topic-mastery
Authorization: Bearer <accessToken>
```

Cada linha traz matéria, assunto, `masteryScore`, tentativas, acertos, sequência,
`status`, última prática, próxima revisão e `due`. A gravação continua sendo
feita pelo `TopicMasteryService` em:

- `POST /questions/:id/attempt` (questão avulsa);
- submissão de simulado;
- conclusão de tarefa de estudo do cronograma (`registerStudy`).

**Não houve migration nem mudança de endpoint nesta entrega.** O mapa é somente
leitura sobre dados que já existiam.

## Estados e faixas

| `TopicMasteryStatus` | Faixa no mapa | Leitura |
| --- | --- | --- |
| `DOMINADO` | Dominado | Acerta com consistência |
| `PRATICANDO` | Em progresso | Está evoluindo |
| `APRENDENDO` | Atenção | Ainda há lacunas |
| `PRECISA_REFORCO` | Crítico | Prioridade de revisão |
| `NAO_ESTUDADO` | Não estudado | Sem tentativa/registro |

O cálculo do estado e do `masteryScore` é o mesmo do cronograma adaptativo e do
caderno de erros; o mapa não recalcula nem sobrescreve nada.

## Mapa de calor

| Domínio | Nível | Cor |
| --- | --- | --- |
| 0 | 0 | Cinza |
| 1–24 | 1 | Laranja |
| 25–49 | 2 | Âmbar |
| 50–74 | 3 | Lima |
| 75–100 | 4 | Verde |

## O que mais cai (28/12/2026)

A visão "O que mais cai" (`/app/dominio?visao=o-que-cai`) conta as questões
publicadas de uma prova por assunto e mostra, ao lado, o domínio do aluno.

- **API:** `GET /topic-incidence?exam=ENEM` (com login). Conta só questão
  publicada, sem subitem e com assunto cadastrado. Sem migration.
- **Grupos:** "Cai muito" são os assuntos que juntos somam metade das questões;
  "Cai às vezes", os que completam 80%; o resto é "Cai pouco". Assuntos com a
  mesma quantidade ficam no mesmo grupo.
- **Comece por aqui:** quantidade de questões × quanto falta dominar
  (`1 − masteryScore/100`). Assunto dominado sai; nunca praticado conta inteiro.
- **Limites:** é o que já caiu, no recorte de anos do nosso banco, com todas as
  aplicações de cada ano (regular, PPL etc.). Ano com mais aplicações pesa mais.
  O cronograma não usa esta conta: ele tem a própria, com o banco inteiro.

## Quanto custou cada erro (28/12/2026)

No resultado do simulado, cada questão errada ou em branco mostra quantos pontos
a área teria a mais se só ela estivesse certa (`missCosts`, em
`src/schedules/enem-tri.ts`). Usa o mesmo modelo da nota estilo TRI, então tem os
mesmos limites: a dificuldade é a cadastrada, ajustada pelo acerto dos alunos, e
não a calibração oficial. Os valores não se somam, e área com menos de 10
questões fica fora.

## Limites conhecidos

- **Habilidade do ENEM (entregue em 14/11/2026):** a visão "Por habilidade do
  ENEM" mostra o acerto por H1–H30 da Matriz de Referência, com as questões
  classificadas pela IA e validadas por quem gerencia o banco. Ver
  `docs/HABILIDADES_ENEM.md`. Subassunto continua fora: o modelo tem dois
  níveis (`Subject` → `Topic`).
- **Tópicos nunca tocados:** como `TopicMastery` só nasce depois de tentativa ou
  tarefa de estudo, o mapa mostra o que já tem registro. O cronograma continua
  sendo a visão dos tópicos ainda não estudados.
- **Histórico (entregue em 13/11/2026):** o card "Evolução nas últimas 8
  semanas" mostra o domínio médio a cada 7 dias (geral e por matéria) e o que
  subiu, caiu ou começou na semana (`GET /users/me/topic-mastery/evolution`).
  Cada ponto usa o último valor conhecido do tópico; tópico ainda não estudado
  não conta como zero.
- **Videoaulas (entregue em 13/11/2026):** cada assunto do mapa tem o botão de
  videoaulas do YouTube no nível do aluno (seção "Videoaulas" abaixo).
- **Subassunto/habilidade e histórico não alteram a conclusão do item 30 no
  inventário:** a entrega cobre matéria, assunto, estados e mapa de calor.

## Testes

O check puro `lumina-app/test/mapa-dominio.check.ts` cobre:

- tradução dos cinco estados para as cinco faixas;
- limites exatos do mapa de calor e cores distintas;
- acerto (incluindo divisão por zero);
- datas em UTC, revisão pendente, revisão futura e ausência de revisão;
- resumo com contagens, média, acerto e revisão pendente;
- filtros combinados, busca sem acento/caixa e estado dos filtros;
- agrupamento preservando a ordem da API e faixa dominante com empate.

Execução:

```bash
cd lumina-app
npm test
npm run typecheck
npm run build
npm run lint
```

## Videoaulas (item 24)

`GET /ai/videos?topicId=…` busca no YouTube (YouTube Data API v3) aulas do
assunto no nível do aluno, pelo domínio no tópico: abaixo de 40, "aula do
zero"; de 40 a 74, "aula com exemplos ENEM"; a partir de 75, "exercícios
resolvidos ENEM". Mostra título, canal, duração, link e o motivo, montado a
partir dos dados reais do vídeo e do domínio (sem texto gerado por IA, para
não inventar). Filtra shorts e vídeos longos demais, usa `safeSearch=strict`
e guarda o resultado por 24 h (cada busca gasta 100 das 10.000 unidades
diárias). Sem `YOUTUBE_API_KEY`, ou se a API falhar, o app mostra o link da
busca já pronta no YouTube.
