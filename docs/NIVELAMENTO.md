# Nivelamento (item 42)

> **Status:** implementado em 15/11/2026 como "plano de recuperação"; **reformulado como Nivelamento em dezembro de 2026.** Migration `20261207120000_leveling_plans`: só renomeia (`recovery_plans` → `leveling_plans`, `recovery_plan_status` → `leveling_plan_status`, chave, índices e chaves estrangeiras) e acrescenta `track_id` e `track_position`. Nenhum registro é apagado.

O nivelamento identifica lacunas de aprendizagem e desenvolve o que falta para o aluno avançar. Não é só corrigir erros: começa pelos fundamentos, sobe da base ao avanço, consolida dias depois e reavalia o domínio. O resultado é "pronto para avançar" (domínio 70+) ou "mais um ciclo", com outras questões.

## Diagnóstico

`GET /leveling/diagnosis` (o aluno; professor com `?studentId=` para aluno das suas turmas, senão 403).

- **Lacuna:** assunto estudado com domínio abaixo de 70 ou marcado como "precisa de reforço". Com domínio abaixo de 40 ou marcado para reforço, é "lacuna importante"; senão, "em desenvolvimento".
- Por matéria, as lacunas saem **na ordem da trilha curricular** (`lumina-backend/src/schedules/topic-sequence.ts`: base → intermediário → avançado, do que serve de base para o que depende dele). Assunto fora da trilha vai para o fim.
- Para uma lacuna intermediária ou avançada, o diagnóstico aponta as lacunas de **fundamento** que vêm antes ("Antes, vale firmar: Frações, Porcentagem").
- Matérias com mais lacunas importantes primeiro.

## Trilha

`POST /leveling/track { subjectId, studentId?, classId? }`: um nivelamento para cada uma das primeiras lacunas da matéria que ainda não estão em andamento, na ordem da trilha, até completar as vagas (máximo de **3 em andamento**). Os planos da trilha compartilham `trackId` e têm `trackPosition` (1º, 2º, 3º). Assunto sem questão no banco fica de fora, e a resposta diz qual (`skipped`).

## Etapas

Os códigos guardados não mudaram (os planos antigos continuam valendo); a tela nomeia cada etapa pelo tipo:

| # | Código | Etapa | Regra |
|---|---|---|---|
| 1 | VIDEO | **Fundamentos**: estudar o conteúdo | videoaulas do assunto no nível do aluno e até 5 materiais da central das turmas do aluno (do assunto primeiro, depois da matéria). Recomendada, não bloqueia |
| 2 | EASY | **Base** | até 4 questões fáceis |
| 3 | MEDIUM | **Aplicação** | até 4 médias; libera quando a base bate a meta |
| 4 | HARD | **Avanço** | até 2 difíceis; libera quando a aplicação bate a meta |
| 5 | REVIEW | **Consolidação** | 3 dias depois: refaz as que errou na primeira tentativa (sem erros, até 3 das praticadas) |
| 6 | REASSESS | **Reavaliação do domínio** | ao terminar a consolidação, guarda o domínio antes → depois e o resultado (`outcome`: `READY` ou `KEEP_DEVELOPING`) |

## Quem cria (um assunto)

| Quem | Onde | Assunto |
|---|---|---|
| O próprio aluno | `/app/nivelamento` ("Nivelar este assunto" ou "Montar trilha") ou o mapa de domínio (ícone de boia nos assuntos em **atenção** ou **críticos**) | o assunto escolhido |
| O professor | Alertas pedagógicos de desempenho (baixo acerto, queda, sequência de erros): "Criar nivelamento" | **automático:** a maior lacuna do aluno (menor domínio entre os que têm tentativas) |

O professor só cria plano para aluno de turma ativa em que leciona (403). Cada aluno tem no máximo **3 planos ativos** e **um por assunto** (409).

## Regras das etapas

- **Meta:** com até 2 questões, todas; acima disso, 70% arredondado (3 → 2, 4 → 3).
- A **última resposta** de cada questão conta (refazer corrige), e a etapa que bateu a meta **fica concluída**: errar de novo na revisão não desfaz.
- A revisão só conta respostas dadas depois da data agendada e do fim das etapas de questões.
- As questões são respondidas dentro do plano, com o mesmo componente do banco (dica, LuminIA, gabarito comentado). O progresso é recalculado a cada resposta, sem apagar o gabarito que o aluno acabou de ver; ao bater a meta, a tela mostra "Etapa concluída" e o aluno escolhe quando seguir.

## De onde vêm as questões

O banco é esparso (em 15/11/2026, metade dos 151 assuntos tinha até 2 questões). As questões vêm de um funil:

1. do próprio **assunto**;
2. das **habilidades do ENEM** das questões do assunto (`docs/HABILIDADES_ENEM.md`), na mesma matéria;
3. da **matéria**.

Dentro de cada nível: nunca respondidas primeiro, depois as que o aluno errou, por último as que já acertou. Se faltar questão de uma dificuldade, a etapa completa com o nível vizinho e avisa; sem nenhuma, a etapa é pulada e o plano diz por quê. A tela explica quando o assunto sozinho não bastou ("o plano usa 1 do assunto, 9 da mesma habilidade do ENEM, 38 da matéria"). As questões vêm do banco central e do workspace pessoal do aluno.

## API

Os caminhos novos ficam em `/leveling`. O antigo, `/recovery-plans`, continua respondendo durante a troca de versões no deploy e pode sair depois.

| Método | Rota | Uso |
|---|---|---|
| GET | `/leveling/diagnosis` | diagnóstico de lacunas (`studentId` opcional, para o professor) |
| POST | `/leveling/track` | trilha de uma matéria |
| POST | `/leveling` | nivelamento de um assunto (`topicId` opcional; `studentId`, `classId`, `alertId` para o professor) |
| GET | `/leveling/mine` | nivelamentos do aluno, com progresso |
| GET | `/leveling/teacher?studentId=` | nivelamentos dos alunos das turmas do professor |
| GET | `/leveling/:id` | um nivelamento (aluno, quem criou ou professor da turma; 404 para os demais) |
| POST | `/leveling/:id/video` | o aluno marca os fundamentos como estudados |
| POST | `/leveling/:id/cancel` | cancela (aluno ou quem criou) |

## Telas

- `/app/nivelamento` (o antigo `/app/recuperacao` redireciona): "Meus nivelamentos" (etapas, progresso, fundamentos com videoaulas e materiais, resultado da reavaliação e "Começar um novo ciclo") e o diagnóstico por matéria, com "Nivelar este assunto" e "Montar trilha".
- `/app/acompanhamento`: seção "Nivelamento" com aluno, assunto, situação, posição na trilha, progresso e domínio antes → depois.
- Relatórios de turma e institucional: "nivelamentos em andamento". Relatórios salvos antes da mudança guardam o mesmo número como `recoveryPlans`, e a tela lê os dois.

## Validado no navegador (15/11/2026, ainda como plano de recuperação)

Com o aluno de teste: o plano de Logaritmos foi criado pelo mapa de domínio (o assunto tinha 1 questão; o plano usou a habilidade MT-H3 e a matéria e explicou isso). Três acertos na etapa fácil liberaram as médias, e as respostas seguintes mantiveram o gabarito na tela. O professor de teste viu o plano do aluno na lista dele.

## Limites

- Notificação ao aluno quando o professor cria um plano depende do módulo de notificações (item 51).
- A videoaula usa a busca do YouTube; a lista de vídeos depende de `YOUTUBE_API_KEY`.
- Sem questões geradas por IA para completar assuntos esparsos: a geração existe ("criar questão parecida"), mas gastaria a cota gratuita e as questões não teriam revisão.
