# Próximos vestibulares e concursos

Lista de prioridade para o que entra depois na Lumina. Atualizada em 25/12/2026, depois da importação das provas de 2020 em diante.

## O que a Lumina atende hoje

| Trilha | Questões no banco | Calendário e véspera | Formato próprio |
|---|---|---|---|
| ENEM | Sim (2020 a 2025, os dois dias) | Sim (1º e 2º dia) | Simulado ENEM, TRI, redação por competência, Sisu |
| Fuvest | Sim (1ª fase, 2020 a 2027) | Sim (1ª e 2ª fase) | Não |
| Uerj | Sim (Exame de Qualificação, 2020 a 2027) | Sim (Exame Discursivo) | Não |
| UECE | Sim (1ª fase, 2020.1 a 2027.1; 2ª fase objetiva, 2020.1 a 2026.2) | Não | Não |
| ITA | Sim (1ª fase, 2020 a 2026) | Não | Não |
| IME | Sim (1ª fase, 2020 a 2025) | Não | Não |
| Unicamp | Sim (1ª fase, 2020 a 2027; 2ª fase, 2026 e 2027) | Sim (1ª e 2ª fase) | Não |
| Unesp | Sim (1ª fase, 2020 a 2027) | Sim (1ª e 2ª fase) | Não |

Essas são as opções da escolha de trilha no cadastro (`lumina-app/src/lib/study-tracks.ts`), mais "Outro vestibular ou concurso" com o nome digitado. Quem escolhe Outro vê que as questões dessa prova ainda não estão no banco.

A resposta "Outro" é o melhor dado para esta lista: depois de algumas semanas de beta, contar os nomes digitados (`user_profiles.study_track_other`) e reordenar.

## Como a prioridade foi decidida

1. **Encaixe no que já existe**: provas de múltipla escolha com 5 alternativas reaproveitam banco, simulado, revisão e caderno de erros sem mudar nada. Discursivas com subitens também já cabem, desde que haja resposta esperada oficial. Provas com somatória ou V/F pedem trabalho novo.
2. **Demanda**: número de inscritos e peso no público do beta (Ceará, Sudeste).
3. **Direito de usar as questões**: o ENEM é público (INEP). Em 19/12 o usuário decidiu publicar também FUVEST, UERJ, UECE, ITA e IME, citando banca, ano e fonte em cada questão; em 22/12 autorizou o mesmo para Unicamp e Unesp. Para outras bancas, conferir a política de reprodução antes.
4. **Esforço de importação**: PDF com texto (rápido) ou digitalizado (OCR e revisão manual).

Datas não entram aqui: cada prova só vai para `exam-catalog.ts` como confirmada depois de sair o edital.

## Levantamento de demanda (25/12/2026)

Inscritos na edição mais recente encontrada. Os números vêm de notícias e páginas das bancas; os marcados com * vieram de portal de cursinho ou agregador e devem ser conferidos antes de citar em público.

### Vestibulares e exames que ainda não temos

| Prova | Inscritos | Encaixe |
|---|---|---|
| **ENEM 2026** | 5.055.818 | Pronto: é a edição que falta de uma prova que já temos. Gabarito oficial em 18/11/2026, uma questão de Matemática anulada; reaplicação em 15 e 16/12 |
| **Encceja** | 744.164 (2025), 629.821 no ensino médio* | Múltipla escolha e redação; mesma fonte do ENEM (Inep) |
| **UEMA** | 45.526 (2025)* | Conferir formato |
| **UFPR** | 43.290 (2027) | 1ª fase objetiva; 2ª discursiva |
| **UEA** | 35.506 (2025)* | Conferir formato |
| **PAS/UnB** | 24.121 na 1ª etapa (2026) e cerca de 18 mil na 2ª | Certo/Errado com desconto: formato novo |
| **UFRGS** | 22.742 (2026) | Conferir formato |
| **UEL** | 18.486 (2027) | Objetiva; alguns cursos têm discursiva |
| **UnB** | 16,8 mil (2026) | Certo/Errado: formato novo |
| **SSA 3/UPE** | 15.369 (2027) | Seriado: pede trilha por etapa |
| **UEM** | 11.840 (inverno de 2026)* | Somatória: formato novo |
| **UFSC** | Não achado | Somatória: formato novo |
| **Medicina (Einstein, Santa Casa, Famerp, Famema)** | Não achado | Santa Casa, Famerp e Famema são da Vunesp, a mesma banca da Unesp |

### Concursos militares

| Prova | Inscritos | Observação |
|---|---|---|
| **ESA** | 72.008 (2026)* | Nível médio; o maior dos militares achados |
| **EsPCEx** | 23.392 (2026)*, contra 30.875 em 2025 | Nível médio |
| **EEAR** | 18.932 (2027.1)* | Nível médio |
| **Colégio Naval** | 13.315 (2026)* | Nível fundamental |
| **AFA, EFOMM, EPCAR, Escola Naval** | Não achado | Conteúdo de exatas próximo de ITA e IME |

### Concursos civis

| Concurso | Inscritos na última edição | Próxima |
|---|---|---|
| **CNU (CPNU)** | 2.114.145 (2024) e cerca de 761.500 (2025, FGV) | 3ª edição em estudo |
| **Banco do Brasil** | Mais de 1,6 milhão (2022)* | Esperado para 2027, sem confirmação |
| **Caixa** | 1.201.097 (2024, Cesgranrio)* | Esperado para 2027, sem confirmação |
| **Transpetro** | 451.754 (2026)* | Sem previsão achada |
| **INSS, PRF, Polícia Penal Federal** | Não achado | Governo citou novos concursos em 2027; faltam autorizações |
| **PM do Ceará (soldado)** | Não achado | Última seleção (2025) feita pela CEV/UECE, banca que já conhecemos |

Concurso civil pede disciplinas que a Lumina não tem (Direito, Informática, Conhecimentos Bancários, legislação). Dá para começar pelo que é comum: Português, Matemática e Raciocínio Lógico.

### Ordem sugerida

1. ENEM 2026, depois ENEM PPL e reaplicações.
2. Encceja (ensino médio).
3. EsPCEx, ESA e EEAR, como trilha militar.
4. UFPR e UEL.
5. Medicina com banca Vunesp.
6. Formatos novos: Certo/Errado (UnB e PAS) e somatória (UEM e UFSC).
7. Concursos civis, começando pelas matérias comuns do Banco do Brasil e da Caixa, só se o "Outro" do cadastro mostrar procura.

Antes de publicar qualquer banca nova, falta a decisão do usuário sobre direitos: as autorizações dadas até hoje citam FUVEST, UERJ, UECE, ITA, IME, Unicamp e Unesp.

## Prioridade 1: completar o que já aparece no cadastro

| Prova | Por quê | O que falta |
|---|---|---|
| **ENEM 2026** | Maior público; prova e gabarito oficiais já saíram | Baixar e importar os cadernos |
| **Unicamp, 2ª fase** | Já temos a 1ª fase de 2020 a 2027; 2ª fase de 2026 e 2027 publicada | Cadastrar 2020 a 2025 (respostas oficiais já reunidas) |
| **Unesp, 2ª fase** | Já temos a 1ª fase de 2020 a 2027 | Resposta esperada oficial não encontrada |
| **Uerj, Exame Discursivo** | Já tem calendário e o Exame de Qualificação | Cadastrar 2020 e 2024 a 2027 (padrões de resposta já reunidos) |
| **Fuvest 2ª fase** | Já temos a 1ª | Cadastrar 2023 a 2027 (respostas oficiais já reunidas) |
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

### Situação dos exames em 25/12/2026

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
| UNICAMP, 2ª fase (discursiva) | 2026: 50 · 2027: 50 | 0 |
| UNESP, 1ª fase | 2020: 90 · 2021: 180 · 2022: 180 · 2023: 90 · 2024: 180 · 2025: 180 · 2026: 180 · 2027: 90 | 0 |

Total no banco: 9.724 questões oficiais publicadas.

Limpeza feita em 17 e 18/12: as entradas de teste DEBUG12, PROBE, PROBE12, VALID e VALID11 foram apagadas; "FUVEST 2027" virou "FUVEST" (ano 2027); e as três questões de teste ("7 x 8" e as de ENEM 2022 e 2023) saíram do banco.

**Questão anulada.** O banco de múltipla escolha não tem como mostrar uma questão sem resposta certa. Questão anulada pela banca fica arquivada, com a nota explicando o motivo (ex.: FUVEST 2027, questão 23).

## Próximo passo sugerido

1. Medir o "Outro" no beta e decidir a próxima banca com esses números.
