# Relatórios (item 59)

> **Status: Implementado (16/11/2026).** Migration `20261115180000_report_snapshots` (só adições), aplicada. Última entrega da Fase 3.
>
> **Dezembro de 2026: o relatório individual foi retirado.** O acompanhamento de cada aluno passou a ser a evolução dele com o próprio histórico (`/app/comparar`, ver "Evolução individual" abaixo). A rota `GET /reports/student/:id` saiu, `POST /reports/snapshots` não aceita mais `STUDENT`, e os relatórios individuais já salvos continuam na tabela `report_snapshots`, fora da lista e da leitura. O aluno não acessa mais `/app/relatorios`.

Rota `/app/relatorios` (atalho "Relatórios" no painel).

## Tipos e quem vê

| Relatório | Conteúdo | Quem pode gerar |
|---|---|---|
| **Turma** | alunos (respostas, acerto, estudo, risco), participação, acerto, tempo de estudo, por matéria, questões mais difíceis, sinais pedagógicos, alertas abertos e nivelamentos | professor da turma; coordenação e direção da escola |
| **Matéria** | acerto da matéria em cada turma e as questões com menor acerto | professor (suas turmas); coordenação e direção (turmas da escola) |
| **Institucional** | turmas (alunos, participação, acerto, estudo, em atenção), por matéria, sinais por gravidade e nivelamentos | coordenação e direção |

Fora do escopo, a turma ou o aluno não existem para quem pede (404). O institucional para quem não é da coordenação nem da direção, e o de matéria para quem não tem turma, devolvem 403.

As turmas e os simulados vêm do mesmo cálculo do painel do professor (`TeacherAnalyticsService.analyticsForClasses`), agora reutilizável para qualquer conjunto de turmas. Tudo é **percentual de acerto, nunca nota do ENEM** (a nota TRI depende dos parâmetros de cada item).

## Período

Últimos 7, 30 ou 90 dias, ou o **mês passado** (mês civil no horário de Brasília).

## Exportação

- **PDF:** "Exportar PDF" abre a impressão do navegador com uma versão limpa (sem menus nem o botão da LuminIA); "Salvar como PDF" gera o arquivo.
- **Planilha (CSV):** a tabela principal do relatório (alunos, turmas ou matérias), separada por `;`, com BOM para abrir com acentos no Excel e fórmulas neutralizadas.
- **Dados (JSON):** o relatório completo.

## Relatórios salvos e periódicos

- "Salvar relatório" guarda o retrato do período (`report_snapshots`), para consultar depois mesmo que os dados mudem.
- **Mensal automático:** no primeiro acesso a "Relatórios salvos" em cada mês, a Lumina gera o relatório do mês anterior de cada turma do professor (até 20) e o institucional da coordenação e da direção. O que já existe não é refeito.
- Cada pessoa vê só os relatórios que pediu ou que foram gerados para ela.

## API

| Método | Rota |
|---|---|
| GET | `/reports/scope` |
| GET | `/reports/class/:id?days=` ou `?month=true` |
| GET | `/reports/subject?subject=&classId=&days=` |
| GET | `/reports/institution?days=` |
| GET | `/reports/evolution/me` e `/reports/evolution/student/:id` (evolução individual) |
| GET | `/reports/compare/classes?ids=` (turmas lado a lado) |
| GET / POST | `/reports/snapshots` |
| GET | `/reports/snapshots/:id` |

## Validado em 16/11/2026

Com as contas de `docs/USUARIOS_DE_TESTE.md`:
- o professor gerou o relatório da turma "3º ano A" e o individual do aluno, e salvou;
- o relatório de outubro da turma apareceu sozinho em "Relatórios salvos";
- a coordenação gerou o institucional da Escola Teste Lumina de outubro de 2026, e o mensal automático foi criado;
- o professor recebeu 403 no institucional e o aluno recebeu 404 no relatório da turma;
- o aluno gerou o próprio relatório.

## Limites

- O mensal automático acontece no primeiro acesso do mês, não por agendamento: quem não abre a tela não tem o relatório salvo até abrir.
- O PDF depende da impressão do navegador (não há geração de PDF no servidor).
- Questões avulsas não entram no acerto da turma (o vínculo questão avulsa → turma continua indefinido); entram no relatório individual.

## Evolução individual (12/2026)

Regra: **o aluno só é comparado com o próprio histórico.** Não há ranking, posição nem "acima/abaixo da média da turma" (a antiga comparação com a média da turma saiu).

- `GET /reports/evolution/me?days=` (o aluno) e `GET /reports/evolution/student/:id?days=` (professor, coordenação ou direção de uma turma do aluno; fora disso, 404, conferido antes de qualquer leitura).
- Período atual × anterior do mesmo tamanho: acerto nas questões e nos simulados, questões respondidas, tempo de estudo e média das redações.
- Por matéria (5+ respostas) e por assunto (3+ respostas), por competência da redação (C1–C5, média de 0 a 200), simulados em sequência (cada um contra o anterior do próprio aluno) e acerto semana a semana nas últimas 12 semanas.
- Cada variação vira **evolução, estabilidade ou regressão** (tolerâncias: 1 p.p. no acerto, 3 p.p. entre simulados, 10 pontos nas redações e competências, 5 min no estudo). A leitura geral usa o acerto nas questões; sem amostra, o dos simulados.
- Professor e gestão escolhem a turma e o aluno (lista em ordem alfabética). A comparação de **turmas** lado a lado continua (só agregados).
- Regras puras em `lumina-backend/src/reports/compare-rules.ts`; serviço em `comparison.service.ts`; tela em `lumina-app/src/pages/ComparePage.tsx` e `components/StudentEvolutionView.tsx`.
