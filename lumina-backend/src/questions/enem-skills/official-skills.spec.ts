import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findSkill } from './enem-matrix';

interface OfficialSkill { application: string; number: number; language: string | null; key: string; skill: string }
const load = (year: number) => (JSON.parse(readFileSync(`src/questions/enem-skills/official-skills-${year}.json`, 'utf8')) as { items: OfficialSkill[] }).items;

// Questões com habilidade por ano: 185 por aplicação, menos as anuladas.
const EXPECTED: Record<number, number> = { 2017: 370, 2018: 369, 2019: 370, 2020: 367, 2021: 368, 2022: 369, 2023: 369, 2024: 369, 2025: 552 };

describe('habilidades oficiais do Inep', () => {
  it.each(Object.entries(EXPECTED))('%s: completo, sem repetição e com habilidade da área certa', (year, expected) => {
    const items = load(Number(year));
    expect(items).toHaveLength(expected);
    expect(new Set(items.map((i) => [i.application, i.number, i.language].join())).size).toBe(expected);
    for (const { number, skill } of items) {
      const area = number <= 45 ? 'LC' : number <= 90 ? 'CH' : number <= 135 ? 'CN' : 'MT';
      expect(findSkill(skill)?.area, `${number} ${skill}`).toBe(area);
    }
  });
});
