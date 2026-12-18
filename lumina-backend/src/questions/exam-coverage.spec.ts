import { describe, expect, it } from 'vitest';
import { summarizeCoverage } from './question-catalog.service';

describe('provas com questões publicadas', () => {
  it('junta por prova, soma, ordena os anos e ignora prova sem nome', () => {
    expect(summarizeCoverage([
      { exam: 'ENEM', year: 2023, count: 10 },
      { exam: 'ENEM', year: 2024, count: 93 },
      { exam: 'enem ', year: 2024, count: 2 },
      { exam: 'FUVEST', year: 2027, count: 78 },
      { exam: 'UNICAMP', year: null, count: 1 },
      { exam: '', year: 2024, count: 5 },
      { exam: null, year: null, count: 1 },
    ])).toEqual([
      { exam: 'ENEM', questions: 105, years: [2024, 2023] },
      { exam: 'FUVEST', questions: 78, years: [2027] },
      { exam: 'UNICAMP', questions: 1, years: [] },
    ]);
  });
});

import { editionName } from './exam-bank/exam-bank.service';

describe('nome da edição', () => {
  it('é o nome do exame; o ano digitado no nome sai (fica no campo Ano)', () => {
    expect(editionName(undefined, 'UNICAMP', 2025)).toBe('UNICAMP');
    expect(editionName('  ', 'UNICAMP', 2025)).toBe('UNICAMP');
    expect(editionName('FUVEST 2027', 'FUVEST', 2027)).toBe('FUVEST');
    expect(editionName('ENEM (2024)', 'ENEM', 2024)).toBe('ENEM');
    expect(editionName('ENEM PPL', 'ENEM', 2024)).toBe('ENEM PPL');
    expect(editionName('Vestibular 2026', 'UFPR', 2027)).toBe('Vestibular 2026');
  });
});
