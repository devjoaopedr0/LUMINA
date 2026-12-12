import { describe, expect, it } from 'vitest';
import {
  accuracyBy,
  comparableAccuracy,
  competencyEvolution,
  delta,
  keyedEvolution,
  overallTrend,
  perActive,
  simulationSequence,
  subjectMatrix,
  weeklySeries,
} from './compare-rules';
import * as rules from './compare-rules';

describe('comparação: regras', () => {
  it('variação com tendência e tolerância', () => {
    expect(delta(72, 65)).toEqual({ current: 72, previous: 65, change: 7, trend: 'up' });
    expect(delta(60, 66.5)).toMatchObject({ change: -6.5, trend: 'down' });
    expect(delta(70.4, 70)).toMatchObject({ trend: 'same' });
    expect(delta(70, null)).toMatchObject({ change: null, trend: null });
  });

  it('acerto só com amostra suficiente', () => {
    expect(comparableAccuracy(90, 4)).toBeNull();
    expect(comparableAccuracy(90, 10)).toBe(90);
  });

  it('minutos por aluno ativo', () => {
    expect(perActive(600, 4)).toBe(150);
    expect(perActive(0, 0)).toBe(0);
  });

  it('matriz matéria × turma, por volume, sem amostra pequena', () => {
    const m = subjectMatrix([
      { classId: 'a', subjects: [{ subject: 'Matemática', attempts: 40, accuracy: 62 }, { subject: 'Biologia', attempts: 3, accuracy: 100 }] },
      { classId: 'b', subjects: [{ subject: 'Matemática', attempts: 30, accuracy: 70 }, { subject: 'Biologia', attempts: 12, accuracy: 55 }] },
    ]);
    expect(m.map((r) => r.subject)).toEqual(['Matemática', 'Biologia']);
    expect(m[1].byClass).toEqual({ a: null, b: 55 });
  });

  it('nenhuma regra compara o aluno com a turma', () => {
    expect(Object.keys(rules)).not.toContain('versusAverage');
  });

  it('evolução por recorte: atual × anterior, só com amostra nos dois', () => {
    const rows = keyedEvolution(
      [{ key: 'mat', label: 'Matemática', attempts: 20, accuracy: 70 }, { key: 'fis', label: 'Física', attempts: 8, accuracy: 50 }, { key: 'qui', label: 'Química', attempts: 2, accuracy: 100 }],
      [{ key: 'mat', label: 'Matemática', attempts: 15, accuracy: 55 }, { key: 'fis', label: 'Física', attempts: 3, accuracy: 80 }],
    );
    expect(rows.map((r) => [r.label, r.change, r.trend])).toEqual([['Matemática', 15, 'up'], ['Física', null, null]]);
  });

  it('acerto agrupado por assunto, ignorando quem não tem assunto', () => {
    const rows = accuracyBy(
      [{ t: 'a', isCorrect: true }, { t: 'a', isCorrect: false }, { t: '', isCorrect: true }],
      (r) => (r.t ? { key: r.t, label: r.t.toUpperCase() } : null),
    );
    expect(rows).toEqual([{ key: 'a', label: 'A', attempts: 2, accuracy: 50 }]);
  });

  it('série semanal: 12 semanas, semana vazia sem acerto', () => {
    const now = new Date('2026-12-07T15:00:00Z'); // segunda-feira
    const series = weeklySeries([
      { at: new Date('2026-12-07T12:00:00Z'), isCorrect: true },
      { at: new Date('2026-12-06T12:00:00Z'), isCorrect: false }, // domingo: começa a semana atual
      { at: new Date('2026-11-30T12:00:00Z'), isCorrect: true },
      { at: new Date('2025-01-01T12:00:00Z'), isCorrect: true }, // fora da janela
    ], 12, now);
    expect(series).toHaveLength(12);
    expect(series[11]).toMatchObject({ answered: 2, accuracy: 50 });
    expect(series[10]).toMatchObject({ answered: 1, accuracy: 100 });
    expect(series[0]).toMatchObject({ answered: 0, accuracy: null });
  });

  it('competências da redação: média por período, com tolerância de 10 pontos', () => {
    const rows = competencyEvolution([{ C1: 160, C2: 120 }, { C1: 200, C2: 120 }], [{ C1: 140, C2: 125 }]);
    expect(rows.find((r) => r.competency === 'C1')).toMatchObject({ current: 180, previous: 140, trend: 'up' });
    expect(rows.find((r) => r.competency === 'C2')).toMatchObject({ trend: 'same' });
    expect(rows.find((r) => r.competency === 'C5')).toMatchObject({ current: null, trend: null });
  });

  it('simulados em ordem, cada um contra o anterior do próprio aluno', () => {
    const seq = simulationSequence([
      { id: '2', title: 'B', submittedAt: new Date('2026-11-20'), correct: 30, total: 45 },
      { id: '1', title: 'A', submittedAt: new Date('2026-11-01'), correct: 18, total: 45 },
      { id: '3', title: 'C', submittedAt: new Date('2026-12-01'), correct: 31, total: 45 },
    ]);
    expect(seq.map((s) => [s.id, s.trend])).toEqual([['1', null], ['2', 'up'], ['3', 'same']]);
  });

  it('leitura geral: questões primeiro, simulados se faltar amostra', () => {
    expect(overallTrend(delta(60, 70), delta(80, 60))).toBe('down');
    expect(overallTrend(delta(null, 70), delta(80, 60))).toBe('up');
    expect(overallTrend(delta(null, null), delta(null, 60))).toBeNull();
  });
});
