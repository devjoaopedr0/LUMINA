import { describe, expect, it } from 'vitest';
import { addDays, catalogExam, CONFIRMED, daysBetween, EXAM_PHASES, predictDate, upcomingCatalog } from './exam-catalog';

const phase = (id: string) => EXAM_PHASES.find((p) => p.id === id)!;

describe('previsão das datas', () => {
  it('ENEM: 1º domingo a partir de 3 de novembro acerta os últimos anos', () => {
    const enem1 = phase('enem-1');
    const enem2 = phase('enem-2');
    expect(predictDate(enem1, '2026-11-08', 2023)).toBe('2023-11-05');
    expect(predictDate(enem1, '2026-11-08', 2024)).toBe('2024-11-03');
    expect(predictDate(enem1, '2026-11-08', 2025)).toBe('2025-11-09');
    expect(predictDate(enem1, '2026-11-08', 2026)).toBe('2026-11-08');
    expect(predictDate(enem2, '2026-11-15', 2026)).toBe('2026-11-15');
    expect(predictDate(enem1, '2026-11-08', 2027)).toBe('2027-11-07');
    expect(predictDate(enem2, '2026-11-15', 2027)).toBe('2027-11-14');
  });

  it('as outras: mesmo domingo do mesmo mês do ano anterior', () => {
    // Fuvest 2027: 1º domingo de novembro (01/11/2026) → 1º domingo de novembro de 2027.
    expect(predictDate(phase('fuvest-1'), '2026-11-01', 2027)).toBe('2027-11-07');
    // Unicamp 2ª fase: 5º domingo de novembro de 2026 → novembro de 2027 só tem 4: o último.
    expect(predictDate(phase('unicamp-2'), '2026-11-29', 2027)).toBe('2027-11-28');
    expect(predictDate(phase('unesp-2'), '2026-12-13', 2027)).toBe('2027-12-12');
  });

  it('contas de dias sem fuso', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-06', '2027-11-07')).toBe(336);
  });
});

describe('catálogo', () => {
  it('a partir de hoje: a que está acontecendo, as confirmadas que faltam e as previstas', () => {
    const list = upcomingCatalog('2026-12-07');
    const keys = list.map((e) => e.key);
    // A 2ª fase da Fuvest (6 e 7/12) ainda está acontecendo; a 1ª fase já passou.
    expect(keys).toContain('fuvest-2:2026');
    expect(keys).not.toContain('fuvest-1:2026');
    expect(list.find((e) => e.key === 'unesp-2:2026')).toMatchObject({ status: 'CONFIRMADA', date: '2026-12-13', endDate: '2026-12-14' });
    expect(list.find((e) => e.key === 'enem-1:2027')).toMatchObject({ status: 'PREVISTA', date: '2027-11-07', source: null, focus: 'ENEM_DIA_1', title: 'ENEM 2027 · 1º dia' });
    // Em ordem de data.
    expect([...list].sort((a, b) => a.date.localeCompare(b.date)).map((e) => e.key)).toEqual(keys);
  });

  it('quando a banca confirma, a mesma chave passa a mostrar a data oficial', () => {
    expect(catalogExam('enem-1:2027')).toMatchObject({ status: 'PREVISTA', date: '2027-11-07' });
    const confirmed = [...CONFIRMED, { phaseId: 'enem-1', date: '2027-11-14', source: 'https://inep.test/2027' }];
    expect(catalogExam('enem-1:2027', confirmed)).toMatchObject({ status: 'CONFIRMADA', date: '2027-11-14', source: 'https://inep.test/2027' });
    const upcoming = upcomingCatalog('2027-01-01', 550, confirmed);
    expect(upcoming.filter((e) => e.key === 'enem-1:2027')).toHaveLength(1);
  });

  it('chave inválida não existe', () => {
    expect(catalogExam('nao-existe:2027')).toBeNull();
    expect(catalogExam('enem-1:abc')).toBeNull();
    expect(catalogExam('enem-1')).toBeNull();
  });
});
