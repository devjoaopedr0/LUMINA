# Próximos vestibulares e concursos

Lista de prioridade para o que entra depois na Lumina. Atualizada em 16/12/2026.

## O que a Lumina atende hoje

| Trilha | Questões no banco | Calendário e véspera | Formato próprio |
|---|---|---|---|
| ENEM | Sim (ENEM 2024, 93 publicadas) | Sim (1º e 2º dia) | Simulado ENEM, TRI, redação por competência, Sisu |
| Fuvest | Sim (78 publicadas) | Sim (1ª e 2ª fase) | Não |
| Unicamp | Não | Sim (1ª e 2ª fase) | Não |
| Unesp | Não | Sim (1ª e 2ª fase) | Não |
| Uerj | Não | Sim (Exame Discursivo) | Não |
| UECE | Não (a série existe no banco) | Não | Não |

Essas são as opções da escolha de trilha no cadastro (`lumina-app/src/lib/study-tracks.ts`), mais "Outro vestibular ou concurso" com o nome digitado. Quem escolhe Unicamp, Unesp, Uerj ou Outro vê que as questões dessa prova ainda não estão no banco.

A resposta "Outro" é o melhor dado para esta lista: depois de algumas semanas de beta, contar os nomes digitados (`user_profiles.study_track_other`) e reordenar.

## Como a prioridade foi decidida

1. **Encaixe no que já existe**: provas de múltipla escolha com 5 alternativas reaproveitam banco, simulado, revisão e caderno de erros sem mudar nada. Discursivas e provas com somatória ou V/F pedem trabalho novo.
2. **Demanda**: número de inscritos e peso no público do beta (Ceará, Sudeste).
3. **Direito de usar as questões**: o ENEM é público (INEP). Para as outras bancas é preciso conferir a política de reprodução de cada uma antes de publicar. Até lá, a questão pode entrar só com a referência e o link da prova oficial.
4. **Esforço de importação**: PDF com texto (rápido) ou digitalizado (OCR e revisão manual).

Datas não entram aqui: cada prova só vai para `exam-catalog.ts` como confirmada depois de sair o edital.

## Prioridade 1: completar o que já aparece no cadastro

| Prova | Por quê | O que falta |
|---|---|---|
| **Unicamp** | Já tem calendário; 1ª fase é múltipla escolha | Importar provas da 1ª fase; conferir as 4 alternativas por questão (o banco hoje espera 5) |
| **Unesp** | Já tem calendário; 1ª fase com 5 alternativas | Importar provas da 1ª fase |
| **Uerj** | Já tem calendário | O Exame Discursivo é aberto: precisa de questões discursivas com resposta comentada (mesmo caminho da 2ª fase da Fuvest) |
| **Fuvest 2ª fase** | Já temos a 1ª | Discursivas, mesmo trabalho da Uerj |
| **ENEM de outros anos e PPL** | Maior público; importação em lote do INEP pronta | Rodar a importação dos cadernos que faltam (a regra é a mesma do ENEM 2024) |

## Prioridade 2: novas trilhas com bom encaixe

| Prova | Por quê | Observação |
|---|---|---|
| **UECE** | Público do Ceará; série já existe no banco | Vestibular próprio de múltipla escolha |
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
| **ITA e IME** | Nível muito acima do ENEM, discursivas longas de exatas |

## Concursos (trilha separada)

Militares de nível médio: **EsPCEx, ESA, EEAR, EFOMM, Escola Naval, AFA** e **Colégio Naval** (fundamental). São objetivas com conteúdo próximo do ENEM, mas com edital e pesos próprios, e o público pede material de exatas e português em formato de concurso. Concursos civis (PM, bancos, tribunais) ficam fora até haver demanda medida pela resposta "Outro".

## Próximo passo sugerido

1. Importar as 1ª fases de Unicamp e Unesp (fecha a promessa do cadastro).
2. Medir o "Outro" no beta.
3. Decidir entre UECE e Encceja com esses números.
