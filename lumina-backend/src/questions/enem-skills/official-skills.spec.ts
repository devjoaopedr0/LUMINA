import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findSkill } from './enem-matrix';

interface OfficialSkill { application: string; number: number; language: string | null; key: string; skill: string }
const load = (year: number) => (JSON.parse(readFileSync(`src/questions/enem-skills/official-skills-${year}.json`, 'utf8')) as { items: OfficialSkill[] }).items;

// Questões com habilidade por ano: 185 por aplicação, menos as anuladas.
// De 2013 a 2015 e em 2010 o Inep só informou a habilidade dos itens da prova regular;
// em 2009, só a de Linguagens (44) e Matemática (45).
const EXPECTED: Record<number, number> = { 2009: 89, 2010: 185, 2011: 370, 2012: 370, 2013: 185, 2014: 185, 2015: 185, 2016: 369, 2017: 370, 2018: 369, 2019: 370, 2020: 367, 2021: 368, 2022: 369, 2023: 369, 2024: 369, 2025: 552 };

describe('habilidades oficiais do Inep', () => {
  it.each(Object.entries(EXPECTED))('%s: completo, sem repetição e com habilidade da área certa', (year, expected) => {
    const items = load(Number(year));
    expect(items).toHaveLength(expected);
    expect(new Set(items.map((i) => [i.application, i.number, i.language].join())).size).toBe(expected);
    for (const { number, skill } of items) {
      // Até 2016 o 1º dia era de Humanas e Natureza (em 2009, Natureza primeiro).
      const order = Number(year) >= 2017 ? ['LC', 'CH', 'CN', 'MT'] : Number(year) >= 2010 ? ['CH', 'CN', 'LC', 'MT'] : ['CN', 'CH', 'LC', 'MT'];
      const area = order[Math.floor((number - 1) / 45)];
      expect(findSkill(skill)?.area, `${number} ${skill}`).toBe(area);
    }
  });
});
