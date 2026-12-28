"""
Resume os microdados do ENEM (Inep) por questão: % em cada alternativa e % de
acerto por faixa de nota. Gera src/questions/enem-item-stats/data-<ano>.json.

    python scripts/enem-microdados.py microdados_enem_2025.zip 2025
    python scripts/enem-microdados.py microdados_enem_2025.zip 2025 --habilidades

Com --habilidades, grava só a habilidade oficial de cada questão, em
src/questions/enem-skills/official-skills-<ano>.json (segundos; inclui a PPL).

- Lê direto do zip, em blocos. O arquivo de respostas usa Deflate64, que o
  Python não abre: precisa do `unzip` no PATH (vem com o Git para Windows).
- Só saem totais. Nenhuma linha de participante é gravada.
- O número da questão é o do caderno azul, o mesmo do nosso acervo.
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

BASE = {'LC': 1, 'CH': 46, 'CN': 91, 'MT': 136}
LETTERS = 'ABCDE'
# Nota da área: até 499, 500 a 599, 600 a 699, 700 ou mais.
BANDS = [500, 600, 700]
# Com menos gente que isso, a porcentagem diz pouco (a reaplicação de 2025 tem ~300).
MIN_PARTICIPANTS = 1000
# Caderno azul de cada aplicação no arquivo de itens. Conferido questão a questão com o nosso gabarito.
BLUE = {2025: {'REGULAR': {'LC': 1459, 'CH': 1447, 'CN': 1483, 'MT': 1471}, 'BELEM': {'LC': 1529, 'CH': 1520, 'CN': 1511, 'MT': 1502}}}

# Aplicações sem gente suficiente para estatística, mas com habilidade no arquivo de itens.
SKILLS_ONLY = {2025: {'PPL': {'LC': 1549, 'CH': 1539, 'CN': 1569, 'MT': 1559}}}

LUT = np.full(256, 7, np.uint8)  # A-E = 0..4, em branco = 5, dupla marcação = 6
for i, char in enumerate('ABCDE.*'):
    LUT[ord(char)] = i


def load_booklets(archive, folder, year):
    """(área, caderno) -> {(língua ou None, posição 0..44): (item, gabarito)} e o gabarito inteiro."""
    booklets = {}
    with archive.open(f'{folder}/DADOS/ITENS_PROVA_{year}.csv') as raw:
        for row in csv.DictReader(io.TextIOWrapper(raw, 'latin-1'), delimiter=';'):
            area, position = row['SG_AREA'], int(row['CO_POSICAO'])
            language = int(row['TP_LINGUA']) if area == 'LC' and position <= 5 else None
            booklets.setdefault((area, int(row['CO_PROVA'])), {})[(language, position - BASE[area])] = (int(row['CO_ITEM']), row['TX_GABARITO'])
    return booklets


def full_key(area, booklet):
    order = [(l, p) for l in (0, 1) for p in range(5)] + [(None, p) for p in range(5, 45)] if area == 'LC' else [(None, p) for p in range(45)]
    return ''.join(booklet[slot][1] for slot in order) if all(slot in booklet for slot in order) else None


def export_skills(path, year):
    archive = zipfile.ZipFile(path)
    codes = {code: (application, area) for application, by_area in {**BLUE[year], **SKILLS_ONLY.get(year, {})}.items() for area, code in by_area.items()}
    rows = []
    with archive.open(f'microdados_enem_{year}/DADOS/ITENS_PROVA_{year}.csv') as raw:
        for row in csv.DictReader(io.TextIOWrapper(raw, 'latin-1'), delimiter=';'):
            application, area = codes.get(int(row['CO_PROVA']), (None, None))
            # Item anulado não tem gabarito nem habilidade que sirva.
            if application is None or row['TX_GABARITO'] not in LETTERS or not row['CO_HABILIDADE']:
                continue
            number = int(row['CO_POSICAO'])
            language = {'0': 'INGLES', '1': 'ESPANHOL'}[row['TP_LINGUA']] if number <= 5 else None
            rows.append({'application': application, 'number': number, 'language': language, 'key': row['TX_GABARITO'], 'skill': f"{area}-H{int(row['CO_HABILIDADE'])}"})
    rows.sort(key=lambda r: (r['application'], r['number'], r['language'] or ''))
    out = os.path.join(os.path.dirname(__file__), '..', 'src', 'questions', 'enem-skills', f'official-skills-{year}.json')
    with open(out, 'w', encoding='utf-8', newline='\n') as f:
        f.write('{"year":%d,"items":[\n%s\n]}\n' % (year, ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows)))
    print(len(rows), 'habilidades')


def main(path, year):
    archive = zipfile.ZipFile(path)
    folder = f'microdados_enem_{year}'
    booklets = load_booklets(archive, folder, year)
    by_key = {(area, full_key(area, b)): b for (area, _), b in booklets.items()}
    # Só os itens dos cadernos que vamos publicar.
    wanted = {item for codes in BLUE[year].values() for area, code in codes.items() for item, _ in booklets[(area, code)].values()}

    columns = ['TP_LINGUA'] + [f'{name}_{area}' for area in BASE for name in ('TP_PRESENCA', 'CO_PROVA', 'NU_NOTA', 'TX_RESPOSTAS', 'TX_GABARITO')]
    text = {f'{name}_{area}': str for area in BASE for name in ('TX_RESPOSTAS', 'TX_GABARITO')}
    counts, unknown, rows = {}, {}, 0
    stream = subprocess.Popen(['unzip', '-p', path, f'{folder}/DADOS/RESULTADOS_{year}.csv'], stdout=subprocess.PIPE)
    for chunk in pd.read_csv(stream.stdout, sep=';', encoding='latin-1', usecols=columns, dtype=text, chunksize=200_000):
        rows += len(chunk)
        for area in BASE:
            present = chunk[(chunk[f'TP_PRESENCA_{area}'] == 1) & chunk[f'TX_RESPOSTAS_{area}'].notna() & chunk[f'NU_NOTA_{area}'].notna()]
            # O código do caderno nem sempre bate entre os dois arquivos (Belém 2025); o gabarito inteiro, sim.
            for key, group in present.groupby(f'TX_GABARITO_{area}'):
                booklet = by_key.get((area, key))
                if booklet is None:
                    unknown[area] = unknown.get(area, 0) + len(group)
                    continue
                answers = LUT[np.array(group[f'TX_RESPOSTAS_{area}'].tolist(), dtype='S45').view(np.uint8).reshape(len(group), 45)]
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

    result = {'year': year, 'items': []}
    for application, codes in BLUE[year].items():
        for area, code in codes.items():
            for (lang, position), (item, key) in sorted(booklets[(area, code)].items(), key=lambda e: (e[0][0] or 0, e[0][1])):
                table = counts.get(item)
                if table is None or key not in LETTERS or table.sum() < MIN_PARTICIPANTS:
                    continue
                total, right = table.sum(), LETTERS.index(key)
                result['items'].append({
                    'application': application,
                    'number': position + BASE[area],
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
    print(rows, 'linhas;', len(result['items']), 'questões; sem caderno conhecido:', unknown)


if __name__ == '__main__':
    (export_skills if '--habilidades' in sys.argv else main)(sys.argv[1], int(sys.argv[2]))
