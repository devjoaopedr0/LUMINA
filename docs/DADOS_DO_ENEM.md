# Como foi no ENEM: dados do Inep por questão

> 28/12/2026. ENEM 2025, aplicação regular e Belém: 367 questões. Sem migration.

## O que o aluno vê

Depois de responder uma questão do ENEM 2025, em qualquer tela que use o cartão
de resolução, aparece o quadro **Como foi no ENEM 2025**: quanto cada alternativa
foi marcada, o erro mais comum, o acerto por faixa de nota da área e uma frase
que compara com a resposta dele. Antes da resposta nada aparece, porque a
alternativa mais marcada entregaria o gabarito. Os dados vêm em `enemStats`, na
resposta de `POST /questions/:id/attempt`.

## De onde vem

Microdados oficiais: `https://download.inep.gov.br/microdados/microdados_enem_2025.zip`
(1,04 GB). O zip não entra no repositório. O script lê direto dele e grava só totais:

```bash
cd lumina-backend
python scripts/enem-microdados.py caminho/microdados_enem_2025.zip 2025
```

Precisa de `numpy`, `pandas` e do `unzip` no PATH; leva uns 4 minutos.

## Como a questão é encontrada

Pelo lugar dela na prova (`exam_paper_questions`: ano, edição, número), que segue
o caderno azul. Se a alternativa correta cadastrada não é a do Inep, o quadro não
aparece: melhor sem número do que com número errado. Em 28/12/2026 as 367 batiam.

## O que ficou de fora

- **Reaplicação/PPL 2025:** o arquivo só traz cerca de 300 participantes por questão.
- **Questões 123, 132 e 174 da aplicação regular:** anuladas pelo Inep.
- **Outros anos:** é preciso baixar o zip do ano e incluir os códigos do caderno
  azul em `BLUE`, conferindo com o nosso gabarito.

## Cuidados com o arquivo de 2025

- O código do caderno de Belém é um no arquivo de itens e outro no de respostas.
  O script junta pelo gabarito inteiro da prova, não pelo código.
- Um caderno de Ciências da Natureza (19 mil participantes, 0,6%) não tem par no
  arquivo de itens e ficou fora da conta.
- Na PPL, a questão 15 aparece com gabarito B, mas o PDF oficial diz D e 95%
  marcaram D. O nosso banco está certo.

## Próximo passo possível

O arquivo de itens traz os parâmetros oficiais da TRI (discriminação, dificuldade
e acerto ao acaso). Dá para usá-los na nota dos simulados no lugar da dificuldade
cadastrada (`src/schedules/enem-tri.ts`), o que exige recalibrar a régua.
