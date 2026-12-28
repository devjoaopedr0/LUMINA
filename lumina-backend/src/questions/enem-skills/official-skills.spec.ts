import { describe, expect, it } from 'vitest';
import { findSkill } from './enem-matrix';
import official from './official-skills-2025.json';

describe('habilidades oficiais do Inep', () => {
  it('toda habilidade existe na matriz e é da área daquela parte da prova', () => {
    for (const { number, skill } of official.items) {
      const area = number <= 45 ? 'LC' : number <= 90 ? 'CH' : number <= 135 ? 'CN' : 'MT';
      expect(findSkill(skill)?.area, `${number} ${skill}`).toBe(area);
    }
  });

  it('cada questão aparece uma vez, nas três aplicações de 2025', () => {
    expect(new Set(official.items.map((i) => [i.application, i.number, i.language].join())).size).toBe(official.items.length);
    const count = (application: string) => official.items.filter((i) => i.application === application).length;
    // A regular tem 3 anuladas.
    expect([count('REGULAR'), count('BELEM'), count('PPL')]).toEqual([182, 185, 185]);
  });
});
