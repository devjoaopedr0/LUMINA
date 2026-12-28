import { describe, expect, it } from 'vitest';
import data from './data-2025.json';
import { findEnemItemStats } from './enem-item-stats';

const regular = '1º dia · Caderno 1 · Azul';

describe('dados do ENEM por questão', () => {
  it('acha a questão pelo caderno azul e devolve acerto, erro mais comum e faixas', () => {
    const stats = findEnemItemStats([{ year: 2025, edition: regular, number: 1 }], 4)!;
    expect(stats.correctPercent).toBe(61.7);
    expect(stats.topWrong).toEqual({ position: 5, percent: 17.9 });
    expect(stats.alternatives).toHaveLength(5);
    expect(stats.bands.map((band) => band.label)).toEqual(['Até 499', '500 a 599', '600 a 699', '700 ou mais']);
  });

  it('separa inglês de espanhol, mesmo com o nome da edição cortado em 40 caracteres', () => {
    const item = (application: string, language: string) => data.items.find((i) => i.application === application && i.language === language && i.number === 1)!;
    for (const [application, edition] of [['REGULAR', `${regular} · Espanhol`], ['BELEM', `Belém · ${regular} · Espanhol`.slice(0, 40)]]) {
      const row = item(application, 'ESPANHOL');
      expect(findEnemItemStats([{ year: 2025, edition, number: 1 }], 'ABCDE'.indexOf(row.key) + 1)?.participants).toBe(row.participants);
    }
  });

  it('não mostra número quando o gabarito cadastrado não é o do Inep', () => {
    expect(findEnemItemStats([{ year: 2025, edition: regular, number: 1 }], 1)).toBeNull();
  });

  it('PPL, outra cor, outro ano e questão anulada ficam sem dados', () => {
    for (const slot of [
      { year: 2025, edition: `PPL · ${regular}`, number: 1 },
      { year: 2025, edition: '1º dia · Caderno 2 · Amarelo', number: 1 },
      { year: 2024, edition: regular, number: 1 },
      { year: 2025, edition: '2º dia · Caderno 7 · Azul', number: 123 },
    ]) {
      expect([1, 2, 3, 4, 5].map((position) => findEnemItemStats([slot], position))).toEqual([null, null, null, null, null]);
    }
  });

  it('o arquivo é coerente: porcentagens possíveis e nenhum item repetido', () => {
    expect(data.items).toHaveLength(367);
    expect(new Set(data.items.map((i) => [i.application, i.number, i.language].join())).size).toBe(367);
    for (const item of data.items) {
      const sum = item.choices.reduce((a, b) => a + b, 0);
      expect(sum).toBeGreaterThan(97);
      expect(sum).toBeLessThan(100.4);
      expect(item.participants).toBeGreaterThanOrEqual(1000);
    }
  });
});
