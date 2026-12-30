"""
Resume os microdados do ENEM (Inep) por questão: % em cada alternativa e % de
acerto por faixa de nota. Gera src/questions/enem-item-stats/data-<ano>.json.

    python scripts/enem-microdados.py microdados_enem_2025.zip 2025
    python scripts/enem-microdados.py microdados_enem_2025.zip 2025 --habilidades

Com --habilidades, grava só a habilidade oficial de cada questão, em
src/questions/enem-skills/official-skills-<ano>.json (segundos; inclui a PPL).

- Lê direto do zip, em blocos. O arquivo de respostas pode usar Deflate64,
  que o Python não abre: precisa do `unzip` no PATH (vem com o Git para Windows).
- Só saem totais. Nenhuma linha de participante é gravada.
- O número da questão é o do caderno azul, o mesmo do nosso acervo
  (na PPL até 2015, o branco no 1º dia e o cinza no 2º).
"""
import csv
import io
import json
import os
import subprocess
import sys
import zipfile

import numpy as np
import pandas as pd

AREAS = ('LC', 'CH', 'CN', 'MT')


def first_numbers(year):
    """O número da primeira questão de cada área. A ordem mudou em 2010 e em 2017."""
    if year >= 2017:
        return {'LC': 1, 'CH': 46, 'CN': 91, 'MT': 136}
    if year >= 2010:
        return {'CH': 1, 'CN': 46, 'LC': 91, 'MT': 136}
    return {'CN': 1, 'CH': 46, 'LC': 91, 'MT': 136}


LETTERS = 'ABCDE'
# Nota da área: até 499, 500 a 599, 600 a 699, 700 ou mais.
BANDS = [500, 600, 700]
# Com menos gente que isso, a porcentagem diz pouco (a reaplicação de 2025 tem ~300).
MIN_PARTICIPANTS = 1000
# Caderno azul de cada aplicação no arquivo de itens. Conferido questão a questão com o nosso gabarito.
BLUE = {
    2009: {'REGULAR': {'LC': 59, 'CH': 53, 'CN': 49, 'MT': 63}},
    2010: {'REGULAR': {'LC': 95, 'CH': 85, 'CN': 89, 'MT': 99}, 'PPL': {'LC': 111, 'CH': 101, 'CN': 105, 'MT': 115}},
    2011: {'REGULAR': {'LC': 127, 'CH': 117, 'CN': 121, 'MT': 131}, 'PPL': {'LC': 135, 'CH': 134, 'CN': 133, 'MT': 136}},
    2012: {'REGULAR': {'LC': 147, 'CH': 137, 'CN': 141, 'MT': 151}, 'PPL': {'LC': 155, 'CH': 154, 'CN': 153, 'MT': 156}},
    2013: {'REGULAR': {'LC': 177, 'CH': 167, 'CN': 171, 'MT': 181}, 'PPL': {'LC': 185, 'CH': 184, 'CN': 183, 'MT': 186}},
    # 2014 teve três aplicações. A PPL e a 3ª não tiveram caderno azul: valem o branco e o cinza.
    2014: {
        'REGULAR': {'LC': 205, 'CH': 195, 'CN': 199, 'MT': 209},
        'PPL': {'LC': 213, 'CH': 211, 'CN': 212, 'MT': 214},
        'TERCEIRA': {'LC': 225, 'CH': 223, 'CN': 224, 'MT': 226},
    },
    # A PPL não teve caderno azul: valem o branco (1º dia) e o cinza (2º). São os itens da 2ª aplicação (271, 275, 279 e 283).
    2015: {'REGULAR': {'LC': 241, 'CH': 231, 'CN': 235, 'MT': 245}, 'PPL': {'LC': 249, 'CH': 248, 'CN': 247, 'MT': 250}},
    # Em 2016 a PPL usou a prova da 2ª aplicação: as mesmas questões, com outros códigos (356, 351, 361 e 366).
    2016: {'REGULAR': {'LC': 299, 'CH': 295, 'CN': 291, 'MT': 303}, 'PPL': {'LC': 341, 'CH': 336, 'CN': 331, 'MT': 346}},
    2017: {'REGULAR': {'LC': 399, 'CH': 395, 'CN': 391, 'MT': 403}, 'PPL': {'LC': 439, 'CH': 435, 'CN': 433, 'MT': 445}},
    2018: {'REGULAR': {'LC': 455, 'CH': 451, 'CN': 447, 'MT': 459}, 'PPL': {'LC': 495, 'CH': 491, 'CN': 489, 'MT': 501}},
    2019: {'REGULAR': {'LC': 511, 'CH': 507, 'CN': 503, 'MT': 515}, 'PPL': {'LC': 551, 'CH': 547, 'CN': 545, 'MT': 557}},
    2020: {'REGULAR': {'LC': 577, 'CH': 567, 'CN': 597, 'MT': 587}, 'PPL': {'LC': 617, 'CH': 647, 'CN': 637, 'MT': 667}},
    2021: {'REGULAR': {'LC': 889, 'CH': 879, 'CN': 909, 'MT': 899}, 'PPL': {'LC': 969, 'CH': 959, 'CN': 989, 'MT': 979}},
    2022: {'REGULAR': {'LC': 1065, 'CH': 1055, 'CN': 1085, 'MT': 1075}, 'PPL': {'LC': 1105, 'CH': 1095, 'CN': 1125, 'MT': 1115}},
    2023: {'REGULAR': {'LC': 1201, 'CH': 1191, 'CN': 1221, 'MT': 1211}, 'PPL': {'LC': 1281, 'CH': 1271, 'CN': 1261, 'MT': 1251}},
    2024: {'REGULAR': {'LC': 1395, 'CH': 1383, 'CN': 1419, 'MT': 1407}, 'PPL': {'LC': 1353, 'CH': 1343, 'CN': 1333, 'MT': 1323}},
    2025: {
        'REGULAR': {'LC': 1459, 'CH': 1447, 'CN': 1483, 'MT': 1471},
        'BELEM': {'LC': 1529, 'CH': 1520, 'CN': 1511, 'MT': 1502},
        'PPL': {'LC': 1549, 'CH': 1539, 'CN': 1569, 'MT': 1559},
    },
}

# Anos em que Linguagens vem de dois jeitos: com 45 respostas (idioma escolhido e o resto) na maioria das aplicações e com 50 na PPL.
MIXED_SIZES = {2010, 2011, 2012, 2013, 2014}

LUT = np.full(256, 7, np.uint8)  # A-E = 0..4, em branco = 5, dupla marcação = 6
for i, char in enumerate('ABCDE.*'):
    LUT[ord(char)] = i


def member(archive, year, *names):
    """O caminho do arquivo dentro do zip: até 2022 a pasta DADOS fica na raiz, e até 2023 as respostas vêm em MICRODADOS_ENEM."""
    for name in names:
        for path in archive.namelist():
            if path.lower().endswith(f'dados/{name}_{year}.csv'.lower()):
                return path
    sys.exit(f'O zip não tem {" nem ".join(names)} de {year}.')


def read_items(archive, year):
    """Cada linha do arquivo de itens com a língua (ou None) e a posição na área, de 0 a 44."""
    with archive.open(member(archive, year, 'ITENS_PROVA')) as raw:
        rows = list(csv.DictReader(io.TextIOWrapper(raw, 'latin-1'), delimiter=';'))
    # Até 2017 a posição recomeça em cada área, e Linguagens vai até 50: inglês, espanhol e o resto.
    restarts = max(int(row['CO_POSICAO']) for row in rows) <= 50
    # Onde cada área começa no arquivo. O de 2016 usa a ordem nova das áreas, que não é a do caderno.
    first = {area: min(int(row['CO_POSICAO']) for row in rows if row['SG_AREA'] == area) for area in AREAS}
    for row in rows:
        area, position = row['SG_AREA'], int(row['CO_POSICAO'])
        position -= first[area]
        if restarts and area == 'LC' and position >= 5:
            position -= 5
            language = 1 if int(row['CO_POSICAO']) <= 10 else None
        else:
            # Em 2009 não houve língua estrangeira: as 45 de Linguagens são comuns.
            language = int(float(row['TP_LINGUA'])) if year >= 2010 and area == 'LC' and position < 5 else None
        if restarts and language is not None and row['TP_LINGUA'] and int(float(row['TP_LINGUA'])) != language:
            sys.exit(f'Idioma fora do lugar esperado no caderno {row["CO_PROVA"]}: formato desconhecido.')
        yield row, area, language, position


def load_booklets(archive, year):
    """(área, caderno) -> {(língua ou None, posição 0..44): (item, gabarito)} e o gabarito inteiro."""
    booklets = {}
    for row, area, language, position in read_items(archive, year):
        # O item anulado de 2009 vem sem código (0 aqui); anulado não entra no resultado.
        booklets.setdefault((area, int(row['CO_PROVA'])), {})[(language, position)] = (int(row['CO_ITEM'] or 0), row['TX_GABARITO'])
    return booklets


def full_key(area, booklet):
    order = [(l, p) for l in (0, 1) for p in range(5)] + [(None, p) for p in range(5, 45)] if area == 'LC' and (0, 0) in booklet else [(None, p) for p in range(45)]
    return ''.join(booklet[slot][1] for slot in order) if all(slot in booklet for slot in order) else None


def same_key(a, b):
    return a is not None and len(a) == len(b) and all(x == y or 'X' in (x, y) for x, y in zip(a, b))


def find_booklet(booklets, by_key, area, code, key):
    """O caderno com este gabarito. Item anulado vem como X no arquivo de itens e, às vezes, com a letra antiga no de respostas."""
    # O código vem primeiro: cadernos adaptados repetem o gabarito, mas trocam uma ou outra questão.
    booklet = booklets.get((area, code))
    if booklet is not None and same_key(full_key(area, booklet), key):
        return booklet
    if (area, key) in by_key:
        return by_key[(area, key)]
    return next((b for (other, candidate), b in by_key.items() if other == area and same_key(candidate, key)), None)


def answer_matrix(answers, language):
    """
    Uma linha por pessoa, 45 respostas. Até 2021 Linguagens vem com 50: inglês, espanhol e o resto, com 99999 no idioma não escolhido.
    Com 45, as 5 primeiras são do idioma escolhido (conferido em 2014 pelo acerto de quem tirou 600 ou mais).
    """
    sizes = set(answers.str.len())
    if sizes == {50}:
        spanish = language.to_numpy() == 1
        skipped = np.where(spanish, answers.str[:5], answers.str[5:10])
        if not (skipped == '99999').all():
            sys.exit('O idioma não escolhido deveria vir como 99999: formato desconhecido.')
        answers = pd.Series(np.where(spanish, answers.str[5:], answers.str[:5] + answers.str[10:]))
    elif sizes != {45}:
        sys.exit(f'Tamanho de resposta desconhecido: {sizes}')
    return LUT[np.array(answers.tolist(), dtype='S45').view(np.uint8).reshape(len(answers), 45)]


def export_skills(path, year):
    archive = zipfile.ZipFile(path)
    codes = {code: application for application, by_area in BLUE[year].items() for code in by_area.values()}
    first, rows = first_numbers(year), []
    for row, area, lang, position in read_items(archive, year):
        application = codes.get(int(row['CO_PROVA']))
        # Item anulado não tem gabarito nem habilidade que sirva.
        if application is None or row['TX_GABARITO'] not in LETTERS or not row['CO_HABILIDADE']:
            continue
        language = {None: None, 0: 'INGLES', 1: 'ESPANHOL'}[lang]
        rows.append({'application': application, 'number': position + first[area], 'language': language, 'key': row['TX_GABARITO'], 'skill': f"{area}-H{int(row['CO_HABILIDADE'])}"})
    rows.sort(key=lambda r: (r['application'], r['number'], r['language'] or ''))
    out = os.path.join(os.path.dirname(__file__), '..', 'src', 'questions', 'enem-skills', f'official-skills-{year}.json')
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        f.write('{"year":%d,"items":[\n%s\n]}\n' % (year, ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows)))
    print(len(rows), 'habilidades')


def main(path, year):
    archive, first = zipfile.ZipFile(path), first_numbers(year)
    booklets = load_booklets(archive, year)
    # Com gabaritos iguais, vale o caderno que vamos publicar.
    published = {(area, code) for codes in BLUE[year].values() for area, code in codes.items()}
    by_key = {(slot[0], full_key(slot[0], b)): b for slot, b in sorted(booklets.items(), key=lambda e: e[0] in published)}
    # Só os itens dos cadernos que vamos publicar.
    wanted = {item for codes in BLUE[year].values() for area, code in codes.items() for item, _ in booklets[(area, code)].values()}

    columns = ['TP_LINGUA'] * (year >= 2010) + [f'{name}_{area}' for area in AREAS for name in ('TP_PRESENCA', 'CO_PROVA', 'NU_NOTA', 'TX_RESPOSTAS', 'TX_GABARITO')]
    text = {f'{name}_{area}': str for area in AREAS for name in ('TX_RESPOSTAS', 'TX_GABARITO')}
    counts, unknown, rows, malformed = {}, {}, 0, 0
    stream = subprocess.Popen(['unzip', '-p', path, member(archive, year, 'RESULTADOS', 'MICRODADOS_ENEM')], stdout=subprocess.PIPE)
    for chunk in pd.read_csv(stream.stdout, sep=';', encoding='latin-1', usecols=columns, dtype=text, chunksize=200_000):
        rows += len(chunk)
        if year < 2010:
            chunk['TP_LINGUA'] = 0  # sem idioma: só para o resto do código não mudar
        for area in AREAS:
            present = chunk[(chunk[f'TP_PRESENCA_{area}'] == 1) & chunk[f'TX_RESPOSTAS_{area}'].notna() & chunk[f'NU_NOTA_{area}'].notna()]
            # Em 2015, 2 pessoas em 5,7 milhões vieram com 45 respostas de Linguagens, e não 50: não dá para saber a questão de cada letra.
            size = present[f'TX_RESPOSTAS_{area}'].str.len()
            expected = size.isin([45, 50]) if area == 'LC' and year in MIXED_SIZES else size == size.max()
            # Em 2013, 1 resposta de Humanas em 5,2 milhões traz "9". As de 50 letras têm 99999 no idioma não escolhido, conferido em answer_matrix.
            expected &= present[f'TX_RESPOSTAS_{area}'].str.fullmatch('[A-E.*]+') | (size == 50)
            malformed += int((~expected).sum())
            present = present[expected]
            # O código do caderno nem sempre bate entre os dois arquivos (Belém 2025); o gabarito inteiro, sim.
            for (code, key, _), group in present.groupby([f'CO_PROVA_{area}', f'TX_GABARITO_{area}', size[expected]]):
                booklet = find_booklet(booklets, by_key, area, int(code), key)
                if booklet is None:
                    unknown[area] = unknown.get(area, 0) + len(group)
                    continue
                answers = answer_matrix(group[f'TX_RESPOSTAS_{area}'], group['TP_LINGUA'])
                band = np.digitize(group[f'NU_NOTA_{area}'].to_numpy(), BANDS)
                language = group['TP_LINGUA'].to_numpy()
                for (lang, position), (item, _) in booklet.items():
                    if item not in wanted:
                        continue
                    who = slice(None) if lang is None else language == lang
                    cell = band[who].astype(np.int64) * 8 + answers[who, position]
                    counts[item] = counts.get(item, 0) + np.bincount(cell, minlength=32).reshape(4, 8)
    if stream.wait() != 0:
        sys.exit('A leitura do zip falhou no meio: nada foi gravado.')

    result, few = {'year': year, 'items': []}, []
    for application, codes in BLUE[year].items():
        for area, code in codes.items():
            for (lang, position), (item, key) in sorted(booklets[(area, code)].items(), key=lambda e: (e[0][0] or 0, e[0][1])):
                table = counts.get(item)
                if key not in LETTERS:
                    continue
                if table is None or table.sum() < MIN_PARTICIPANTS:
                    few.append((application, position + first[area], 0 if table is None else int(table.sum())))
                    continue
                if table[:, 7].sum():
                    sys.exit(f'Resposta com caractere desconhecido na questão {position + first[area]}.')
                total, right = table.sum(), LETTERS.index(key)
                result['items'].append({
                    'application': application,
                    'number': position + first[area],
                    'language': {None: None, 0: 'INGLES', 1: 'ESPANHOL'}[lang],
                    'key': key,
                    'participants': int(total),
                    'choices': [round(float(100 * table[:, i].sum() / total), 1) for i in range(5)],
                    'bands': [round(float(100 * t[right] / t.sum()), 1) if t.sum() >= 100 else None for t in table],
                })
    out = os.path.join(os.path.dirname(__file__), '..', 'src', 'questions', 'enem-item-stats', f'data-{year}.json')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        f.write('{"year":%d,"items":[\n%s\n]}\n' % (year, ',\n'.join(json.dumps(i, separators=(',', ':')) for i in result['items'])))
    print(rows, 'linhas;', len(result['items']), 'questões; sem caderno conhecido:', unknown, '; pouca gente:', len(few), few[:3], '; fora do formato:', malformed)
    if malformed > 100:
        sys.exit('Muitas respostas fora do formato: confira antes de usar.')


if __name__ == '__main__':
    (export_skills if '--habilidades' in sys.argv else main)(sys.argv[1], int(sys.argv[2]))
