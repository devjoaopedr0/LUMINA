# Próximos vestibulares e concursos

Lista de prioridade para o que entra depois na Lumina. Atualizada em 22/12/2026, depois da importação das provas de 2020 em diante.

## O que a Lumina atende hoje

| Trilha | Questões no banco | Calendário e véspera | Formato próprio |
|---|---|---|---|
| ENEM | Sim (2020 a 2025, os dois dias) | Sim (1º e 2º dia) | Simulado ENEM, TRI, redação por competência, Sisu |
| Fuvest | Sim (1ª fase, 2020 a 2027) | Sim (1ª e 2ª fase) | Não |
| Uerj | Sim (Exame de Qualificação, 2020 a 2027) | Sim (Exame Discursivo) | Não |
| UECE | Sim (1ª fase, 2020.1 a 2027.1; 2ª fase objetiva, 2020.1 a 2026.2) | Não | Não |
| ITA | Sim (1ª fase, 2020 a 2026) | Não | Não |
| IME | Sim (1ª fase, 2020 a 2025) | Não | Não |
| Unicamp | Sim (1ª fase, 2020 a 2027) | Sim (1ª e 2ª fase) | Não |
| Unesp | Sim (1ª fase, 2020 a 2027) | Sim (1ª e 2ª fase) | Não |

Essas são as opções da escolha de trilha no cadastro (`lumina-app/src/lib/study-tracks.ts`), mais "Outro vestibular ou concurso" com o nome digitado. Quem escolhe Outro vê que as questões dessa prova ainda não estão no banco.

A resposta "Outro" é o melhor dado para esta lista: depois de algumas semanas de beta, contar os nomes digitados (`user_profiles.study_track_other`) e reordenar.

## Como a prioridade foi decidida

1. **Encaixe no que já existe**: provas de múltipla escolha com 5 alternativas reaproveitam banco, simulado, revisão e caderno de erros sem mudar nada. Discursivas com subitens também já cabem, desde que haja resposta esperada oficial. Provas com somatória ou V/F pedem trabalho novo.
2. **Demanda**: número de inscritos e peso no público do beta (Ceará, Sudeste).
3. **Direito de usar as questões**: o ENEM é público (INEP). Em 19/12 o usuário decidiu publicar também FUVEST, UERJ, UECE, ITA e IME, citando banca, ano e fonte em cada questão; em 22/12 autorizou o mesmo para Unicamp e Unesp. Para outras bancas, conferir a política de reprodução antes.
4. **Esforço de importação**: PDF com texto (rápido) ou digitalizado (OCR e revisão manual).

Datas não entram aqui: cada prova só vai para `exam-catalog.ts` como confirmada depois de sair o edital.

## Prioridade 1: completar o que já aparece no cadastro

| Prova | Por quê | O que falta |
|---|---|---|
| **Unicamp e Unesp, 2ª fase** | Já temos a 1ª fase de 2020 a 2027 e o calendário | Discursivas: o app já aceita subitens; falta reunir a resposta esperada oficial |
| **Uerj, Exame Discursivo** | Já tem calendário e o Exame de Qualificação | Discursivas: o app já aceita subitens; falta reunir a resposta esperada oficial |
| **Fuvest 2ª fase** | Já temos a 1ª | Discursivas: o app já aceita subitens; falta reunir a resposta esperada oficial |
| **ENEM PPL e reaplicação** | Maior público; os anos regulares de 2020 a 2025 já estão no banco | Baixar e importar os cadernos |

## Prioridade 2: novas trilhas com bom encaixe

| Prova | Por quê | Observação |
|---|---|---|
| **UECE, o que falta** | Público do Ceará; 1ª fase de 2020.1 a 2027.1 e 2ª fase de 2020.1 a 2026.2 já no banco | Falta a 2ª fase de 2027.1: publicar só depois do gabarito definitivo, previsto para 30/12/2026. Os cadernos de francês de 2026.2 e 2027.1 não foram achados |
| **Encceja** | Grande público, conclusão do ensino médio | Múltipla escolha e redação; direitos como o ENEM (INEP) |
| **UEL e UEM (PR)** | Provas próprias de múltipla escolha, bom volume | Conferir formato de cada ano |
| **UFPR** | Vestibular próprio | 1ª fase objetiva, 2ª discursiva |
| **Medicina privada (Einstein, Santa Casa, Famerp, Famema)** | Público que paga, alta procura | Provas curtas e difíceis; conferir direitos com cada faculdade |
| **Seriados (PSS/UFPB, SSA/UPE, SIS/UEA, PAS/UnB)** | Aluno estuda 3 anos para a mesma banca | Precisa de trilha por etapa (1º, 2º e 3º ano) |

## Prioridade 3: exigem formato novo

| Prova | O que muda |
|---|---|
| **UFSC, UEM (parte)** | Questões de somatória: o aluno marca a soma das alternativas certas |
| **UnB e PAS** | Itens Certo/Errado com nota negativa |
| **ITA e IME, 2ª fase** | Discursivas longas de exatas (a 1ª fase objetiva já está no banco) |

## Concursos (trilha separada)

Militares de nível médio: **EsPCEx, ESA, EEAR, EFOMM, Escola Naval, AFA** e **Colégio Naval** (fundamental). São objetivas com conteúdo próximo do ENEM, mas com edital e pesos próprios, e o público pede material de exatas e português em formato de concurso. Concursos civis (PM, bancos, tribunais) ficam fora até haver demanda medida pela resposta "Outro".

## Como colocar uma prova nova

O sistema já está pronto para receber provas de qualquer banca. O filtro de exame do banco e o texto das trilhas leem `GET /public/exam-coverage` (provas com questões publicadas). Assim que a primeira questão de uma prova é publicada, ela aparece no filtro, a trilha dela mostra quantas questões tem e o banco já abre nela para quem marcou essa trilha. Não precisa mudar código.

Passo a passo, com uma conta da equipe do banco (`QUESTION_MANAGE`) ou admin:

1. **Exame.** Em Banco Multibancas → Bancas e provas, confira se o exame existe. Hoje existem ENEM, FUVEST, IME, ITA, UECE, UERJ, UNESP e UNICAMP. Para um vestibular novo, crie a banca e o exame. O "nome do exame" (ex.: `UNICAMP`) é o que aparece no filtro e o que as questões recebem.
2. **Edição.** Crie a edição com o ano no campo Ano e deixe o nome em branco: ela fica com o nome do exame. Não escreva o ano no nome; se escrever, o sistema tira. (Foi esse o motivo do "FUVEST 2027" repetido no filtro, corrigido em 17/12.)
3. **Aplicação, fase e caderno.** Ex.: Regular → 1ª fase → caderno Q.
4. **Importar PDF.** No caderno, "Importar PDF" com o PDF oficial e o link de onde veio (docs/IMPORTACAO_PROVAS.md). A LuminIA lê página por página e cria os rascunhos.
5. **Figuras e gabarito.** Confira os recortes e aplique o gabarito oficial.
6. **Revisão e publicação.** "Enviar para revisão" e aprovar na fila "Questões e revisão". Só a questão publicada conta para o filtro e as trilhas.
7. **Direitos.** Antes de publicar uma banca que não seja o ENEM, confira a política de reprodução dela (seção "Como a prioridade foi decidida").

Quando a prova for de uma trilha que ainda não existe (ex.: UFPR), é preciso acrescentá-la em dois lugares, com o mesmo valor: `lumina-backend/src/users/study-tracks.ts` e `lumina-app/src/lib/study-tracks.ts` (com `examName` igual ao nome do exame). Se a prova tiver datas, acrescente também em `lumina-backend/src/exam-calendar/exam-catalog.ts`, só com edital publicado.

Formatos que o banco ainda não tem (somatória, Certo/Errado) entram como discursiva até existir o formato próprio.

### Situação dos exames em 24/12/2026

Publicadas por ano. "Fora" são as anuladas pela banca e as que ela aceitou com duas respostas; ficam em rascunho ou arquivadas.

| Exame | Publicadas por ano | Fora |
|---|---|---|
| ENEM (com espanhol) | 2020: 183 · 2021: 184 · 2022: 184 · 2023: 184 · 2024: 184 · 2025: 182 | 9 |
| FUVEST, 1ª fase | 2020: 90 · 2021: 90 · 2022: 89 · 2023: 90 · 2024: 89 · 2025: 90 · 2026: 89 · 2027: 79 | 4 |
| UERJ, Qualificação | 2020: 140 · 2021: 74 · 2022: 74 · 2023: 73 · 2024: 138 · 2025: 139 · 2026: 139 · 2027: 138 | 7 |
| UECE, 1ª fase | 2020: 189 · 2021: 97 (só 2021.1) · 2022: 198 · 2023: 197 · 2024: 195 · 2025: 199 · 2026: 197 · 2027: 99 (só 2027.1) | 38 |
| UECE, 2ª fase | 2020: 474 · 2021: 236 (só 2021.1) · 2022: 474 · 2023: 470 · 2024: 470 · 2025: 475 · 2026: 455 (2026.2 sem francês) | 46 |
| ITA, 1ª fase | 2020: 67 · 2021: 68 · 2022: 66 · 2023: 58 · 2024: 59 · 2025: 46 · 2026: 47 | 15 |
| IME, 1ª fase | 2020: 40 · 2021: 38 · 2022: 38 · 2023: 39 · 2024: 40 · 2025: 39 | 6 |
| UNICAMP, 1ª fase | 2020: 90 · 2021: 143 (dois dias, provas diferentes) · 2022: 71 · 2023: 71 · 2024: 72 · 2025: 71 · 2026: 72 · 2027: 72 | 4 |
| UNESP, 1ª fase | 2020: 90 · 2021: 180 · 2022: 180 · 2023: 90 · 2024: 180 · 2025: 180 · 2026: 180 · 2027: 90 | 0 |

Total no banco: 9.624 questões oficiais publicadas.

Limpeza feita em 17 e 18/12: as entradas de teste DEBUG12, PROBE, PROBE12, VALID e VALID11 foram apagadas; "FUVEST 2027" virou "FUVEST" (ano 2027); e as três questões de teste ("7 x 8" e as de ENEM 2022 e 2023) saíram do banco.

**Questão anulada.** O banco de múltipla escolha não tem como mostrar uma questão sem resposta certa. Questão anulada pela banca fica arquivada, com a nota explicando o motivo (ex.: FUVEST 2027, questão 23).

## Próximo passo sugerido

1. Medir o "Outro" no beta e decidir a próxima banca com esses números.
