# Adaptar questões para os alunos

O professor pega uma questão do app e faz uma versão para a turma dele, de dois jeitos: pedindo à LuminIA ou em **"Editar eu mesmo"**, sem IA. Nos dois, ele pode trocar o enunciado, as alternativas (de 2 a 5), a resposta certa, a resolução e a dificuldade. A IA só propõe: nada é gravado antes de o professor ler, editar se quiser e salvar. A questão original nunca muda.

## Onde aparece

- **Banco de questões:** botão "Adaptar para meus alunos" em cada questão, e "Minhas adaptações" para achar as já feitas.
- **Gerador de provas e gerador de listas:** botão "Adaptar" em cada questão da prévia. A versão salva entra no lugar da original.

Só professores (e o admin) têm acesso. A gestão só acompanha, e o aluno não vê o recurso. A API confere o perfil.

## O que a LuminIA pode mudar

| Objetivo | O que muda | A resposta certa pode mudar? |
|---|---|---|
| Mais fácil | Menos etapas, dados mais simples | Sim |
| Mais difícil | Uma etapa a mais de raciocínio | Sim |
| Linguagem mais simples | Palavras comuns, frases diretas | Não |
| Leitura mais leve | Uma ideia por frase, dados em lista (ajuda em dislexia, TDAH e dificuldade de leitura) | Não |

O professor pode escrever uma observação de até 300 caracteres. Ela vai para a IA e **não é gravada**. A tela pede para não escrever nome nem diagnóstico de aluno.

## Conferências

Na edição direta não há conferência da IA: vale o gabarito que o professor marcar. Uma versão igual à original não é salva.

1. A resposta da IA é recusada se mudar a quantidade de alternativas, tiver mais de uma correta, repetir alternativas, ficar igual à original ou citar imagem de fora. Nos objetivos de linguagem, também se trocar a alternativa correta.
2. Uma segunda leitura resolve a nova versão sem ver o gabarito. Se discordar, a tela avisa; quem decide é o professor.
3. Questão com figura não passa pela segunda leitura, porque a IA não vê a figura. A tela pede para conferir.

## Como fica guardada

- No espaço pessoal do professor, como `GENERATED`, com origem "Adaptada (ENEM 2023)". Não passa por questão oficial.
- `metadata.adaptation` guarda o objetivo e a questão que tem as figuras. **Não há migration.**
- As figuras continuam na questão original. Se uma figura for apagada lá, some também da adaptada.
- O aluno vê a questão só dentro da prova ou lista da turma. Para isso, `GET /questions/:id/assets/:assetId` passou a aceitar quem recebeu a questão numa atividade da turma; só a imagem abre, não a questão nem o gabarito.

## Cota

Cada proposta usa uma mensagem da LuminIA. Se a IA falhar, a mensagem volta para a cota. Salvar e "Editar eu mesmo" não gastam.

## Limites de hoje

- Só múltipla escolha, e não vale para subitens que dependem do texto de outra questão.
- Não cria versão por aluno: o professor escolhe em qual prova ou lista usar cada versão.
