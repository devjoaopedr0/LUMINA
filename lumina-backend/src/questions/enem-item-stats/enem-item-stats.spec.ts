import { describe, expect, it } from 'vitest';
import data2009 from './data-2009.json';
import data2010 from './data-2010.json';
import data2011 from './data-2011.json';
import data2012 from './data-2012.json';
import data2013 from './data-2013.json';
import data2014 from './data-2014.json';
import data2015 from './data-2015.json';
import data2016 from './data-2016.json';
import data2017 from './data-2017.json';
import data2018 from './data-2018.json';
import data2019 from './data-2019.json';
import data2020 from './data-2020.json';
import data2021 from './data-2021.json';
import data2022 from './data-2022.json';
import data2023 from './data-2023.json';
import data2024 from './data-2024.json';
import data2025 from './data-2025.json';
import { findEnemItemStats } from './enem-item-stats';

const FILES = [data2009, data2010, data2011, data2012, data2013, data2014, data2015, data2016, data2017, data2018, data2019, data2020, data2021, data2022, data2023, data2024, data2025];
const regular = '1º dia · Caderno 1 · Azul';
const EDITION: Record<string, string> = { REGULAR: regular, BELEM: `Belém · ${regular}`, PPL: `PPL · ${regular}` };

describe('dados do ENEM por questão', () => {
  it('acha a questão pelo caderno azul e devolve acerto, erro mais comum e faixas', () => {
    const stats = findEnemItemStats([{ year: 2025, edition: regular, number: 1 }], 4)!;
    expect(stats.correctPercent).toBe(61.7);
    expect(stats.topWrong).toEqual({ position: 5, percent: 17.9 });
    expect(stats.alternatives).toHaveLength(5);
    expect(stats.bands.map((band) => band.label)).toEqual(['Até 499', '500 a 599', '600 a 699', '700 ou mais']);
  });

  it('em todos os anos separa aplicação e idioma, mesmo com o nome da edição cortado em 40 caracteres', () => {
    for (const { year, items } of FILES) {
      for (const row of items) {
        const base = year > 2010 && year <= 2015 && row.application === 'PPL' ? (row.number <= 90 ? 'PPL · 1º dia · Caderno 9 · Branco' : 'PPL · 2º dia · Caderno 13 · Cinza') : EDITION[row.application];
        const edition = `${base}${row.language === 'ESPANHOL' ? ' · Espanhol' : ''}`.slice(0, 40);
        const stats = findEnemItemStats([{ year, edition, number: row.number }], 'ABCDE'.indexOf(row.key) + 1);
        expect([stats?.year, stats?.participants, stats?.alternatives.map((a) => a.percent)]).toEqual([year, row.participants, row.choices]);
      }
    }
  });

  it('não mostra número quando o gabarito cadastrado não é o do Inep', () => {
    expect(findEnemItemStats([{ year: 2025, edition: regular, number: 1 }], 1)).toBeNull();
  });

  it('outra cor, ano sem dados, 3ª aplicação de 2014, PPL de 2025 e questão anulada ficam sem número', () => {
    for (const slot of [
      { year: 2025, edition: `PPL · ${regular}`, number: 1 },
      { year: 2025, edition: '1º dia · Caderno 2 · Amarelo', number: 1 },
      { year: 2015, edition: '1º dia · Caderno 3 · Branco', number: 1 },
      { year: 2014, edition: '3ª aplicação · 1º dia · Caderno 3 · Branco', number: 1 },
      { year: 2016, edition: 'PPL · 1º dia · Caderno 3 · Branco', number: 1 },
      { year: 2026, edition: regular, number: 1 },
      { year: 2025, edition: '2º dia · Caderno 7 · Azul', number: 123 },
    ]) {
      expect([1, 2, 3, 4, 5].map((position) => findEnemItemStats([slot], position))).toEqual([null, null, null, null, null]);
    }
  });

  it('os arquivos são coerentes: porcentagens possíveis, nenhum item repetido e a prova regular completa', () => {
    const regularCount: Record<number, number> = {};
    for (const { year, items } of FILES) {
      expect(new Set(items.map((i) => [i.application, i.number, i.language].join())).size).toBe(items.length);
      regularCount[year] = items.filter((i) => i.application === 'REGULAR').length;
      for (const item of items) {
        const sum = item.choices.reduce((a, b) => a + b, 0);
        expect(sum, `${year} ${item.application} ${item.number}`).toBeGreaterThan(97);
        expect(sum).toBeLessThan(100.4);
        expect(item.participants).toBeGreaterThanOrEqual(1000);
      }
    }
    // 185 menos as anuladas de cada ano.
    expect(regularCount).toEqual({ 2009: 179, 2010: 185, 2011: 185, 2012: 185, 2013: 185, 2014: 185, 2015: 185, 2016: 185, 2017: 185, 2018: 184, 2019: 185, 2020: 183, 2021: 184, 2022: 184, 2023: 184, 2024: 184, 2025: 182 });
  });
});
