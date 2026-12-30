# Como foi no ENEM: dados do Inep por questão

> 30/12/2026. ENEM 2009 a 2025: 4.586 questões. Sem migration.

## O que o aluno vê

Depois de responder uma questão do ENEM (2009 a 2025), em qualquer tela que use o cartão
de resolução, aparece o quadro **Como foi no ENEM** com o ano: quanto cada alternativa
foi marcada, o erro mais comum, o acerto por faixa de nota da área e uma frase
que compara com a resposta dele. Antes da resposta nada aparece, porque a
alternativa mais marcada entregaria o gabarito. Os dados vêm em `enemStats`, na
resposta de `POST /questions/:id/attempt`.

## De onde vem

Microdados oficiais: `https://download.inep.gov.br/microdados/microdados_enem_<ano>.zip`
(0,5 a 1 GB cada). O zip não entra no repositório. O script lê direto dele e grava só totais:

```bash
cd lumina-backend
python scripts/enem-microdados.py caminho/microdados_enem_2025.zip 2025
```

Precisa de `numpy`, `pandas` e do `unzip` no PATH; leva uns 4 minutos.

## Como a questão é encontrada

Pelo lugar dela na prova (`exam_paper_questions`: ano, edição, número), que segue
o caderno azul. Se a alternativa correta cadastrada não é a do Inep, o quadro não
aparece: melhor sem número do que com número errado. Em 28/12/2026 todas batiam.

| Ano | Regular | Belém | PPL |
| --- | --- | --- | --- |
| 2009 | 179 | | não importada |
| 2010 | 185 | | 90 (só o 1º dia) |
| 2011 | 185 | | sem respostas no arquivo do Inep |
| 2012 | 185 | | menos de 1.000 por questão |
| 2013 | 185 | | menos de 1.000 por questão |
| 2014 | 185 | | menos de 1.000 por questão (a 3ª aplicação também) |
| 2015 | 185 | | 185 |
| 2016 | 185 | | 184 (é a mesma prova da 2ª aplicação) |
| 2017 | 185 | | 85 (só o 1º dia, sem o idioma) |
| 2018 | 184 | | 85 (só o 1º dia, sem o idioma) |
| 2019 | 185 | | sem respostas no arquivo |
| 2020 | 183 | | 184 |
| 2021 | 184 | | 184 |
| 2022 | 184 | | 90 |
| 2023 | 184 | | 185 |
| 2024 | 184 | | sem respostas no arquivo |
| 2025 | 182 | 185 | menos de 1.000 por questão |

## O que ficou de fora

- **Questão com menos de 1.000 participantes**, como a PPL de 2025, as PPL de 2012 e 2013, a PPL e a 3ª
  aplicação de 2014 e metade das de 2017, 2018 e 2022.
- **Questões anuladas** pelo Inep.
- **ENEM digital de 2020 e 2021:** é outra prova, que não está no nosso banco.
- **Ano novo:** é preciso baixar o zip e incluir os códigos do caderno azul em
  `BLUE`, conferindo com o nosso gabarito.

## Cuidados com o formato

- **Até 2017, a posição recomeça em cada área** no arquivo de itens, e Linguagens vai até 50
  (inglês, espanhol e o resto). O script reconhece e converte. Até 2016 a ordem das áreas
  na prova também é outra (`first_numbers`): Humanas e Natureza no 1º dia, Linguagens (idioma
  de 91 a 95) e Matemática no 2º.
- **2016:** a prova segue a ordem antiga, mas o arquivo de itens numera as posições na ordem
  nova. O script parte da menor posição de cada área. Os nomes dos arquivos do zip vêm em minúsculas.
- **2016, 2ª aplicação:** as provas da 2ª aplicação e da PPL têm os mesmos itens nas mesmas posições.
  No banco há uma só edição, a PPL, e os números juntam os participantes das duas.
- **Até 2015, a posição vai de 1 a 180**, já na ordem da prova, e o idioma vem em `TP_LINGUA`.
- **2015, PPL:** a prova publicada pelo Inep é o caderno 9 (Branco) no 1º dia e o 13 (Cinza) no 2º, então
  o lugar da questão segue esses cadernos, não o azul. O arquivo de itens não traz a habilidade da PPL.
- **2015:** duas pessoas têm 45 respostas em Linguagens, em vez de 50. O script descarta e informa.
- **2012:** Linguagens também vem com 45 respostas na regular, com o idioma primeiro, e 50 na PPL.
  Diferente de 2013 a 2015, o Inep deu a habilidade das duas provas.
- **2009:** não houve língua estrangeira, então a prova tem 180 questões, com a 101 anulada. O 1º dia era Natureza (1 a 45) e
  Humanas (46 a 90). O Inep só deu a habilidade de Linguagens e Matemática. A prova é a aplicada em dezembro, não a que vazou.
  Ficaram de fora 1.574 pessoas em Humanas e cerca de 100 nas outras áreas, com caderno que não está no arquivo de itens.
- **2010:** o que chamamos de PPL é também a reaplicação, e tem caderno azul (1 e 7). Só o 1º dia tem respostas no
  arquivo (4.683 participantes). O Inep só deu a habilidade da regular.
- **2011:** os microdados não trazem as respostas da PPL, então ela fica sem número. A regular vem só com 45
  respostas em Linguagens, com o idioma primeiro. O Inep deu a habilidade das duas provas.
- **2013:** Linguagens vem como em 2014 (45 respostas na regular, 50 na PPL). Uma pessoa tem um `9` nas
  respostas de Humanas: o script descarta e informa. O Inep só deu a habilidade da regular.
- **2014:** teve três aplicações (regular, PPL e 3ª), com provas diferentes. A regular traz 45 respostas
  em Linguagens (as 5 do idioma escolhido e as 40 comuns) e as outras, 50 (`MIXED_SIZES`). O Inep só deu a
  habilidade da regular.
- Nos outros anos até 2021, Linguagens vem com 50 respostas: inglês, espanhol e o resto, com
  `99999` no idioma não escolhido. O script para se aparecer outro tamanho.
- Questão anulada é `X` no arquivo de itens e às vezes uma letra no de respostas.
- Cadernos adaptados podem ter o mesmo gabarito do azul e uma ou outra questão
  diferente. O script usa o código do caderno e só recorre ao gabarito inteiro
  quando o código não bate. O arquivo de 2025 é anterior a essa regra: na prática,
  duas questões contam só parte dos participantes, sem distorcer as porcentagens.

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
