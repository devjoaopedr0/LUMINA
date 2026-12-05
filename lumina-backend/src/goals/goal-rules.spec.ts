import { describe, expect, it } from 'vitest';
import { currentWeek, daysLeft, goalWindow, studyProgress, validateGoal, windowRange } from './goal-rules';

// Sexta-feira, 04/12/2026, 15h em Brasília.
const now = new Date('2026-12-04T18:00:00Z');

describe('metas pessoais: regras', () => {
  it('a semana vai de segunda a domingo no fuso de Brasília', () => {
    expect(currentWeek(now)).toEqual({ start: '2026-11-30', end: '2026-12-06' });
    // Domingo 23h em Brasília ainda é a mesma semana (já é segunda em UTC).
    expect(currentWeek(new Date('2026-12-07T02:00:00Z'))).toEqual({ start: '2026-11-30', end: '2026-12-06' });
    // Segunda 00h30 em Brasília começa outra semana.
    expect(currentWeek(new Date('2026-12-07T03:30:00Z'))).toEqual({ start: '2026-12-07', end: '2026-12-13' });
  });

  it('meta com datas próprias usa as datas; semanal usa a semana atual', () => {
    expect(goalWindow({ period: 'CUSTOM', startDate: '2026-12-01', endDate: '2026-12-10' }, now)).toEqual({ start: '2026-12-01', end: '2026-12-10' });
    expect(goalWindow({ period: 'WEEKLY', startDate: null, endDate: null }, now)).toEqual({ start: '2026-11-30', end: '2026-12-06' });
  });

  it('o período em instantes cobre o último dia inteiro', () => {
    const { from, to } = windowRange({ start: '2026-11-30', end: '2026-12-06' });
    expect(from.toISOString()).toBe('2026-11-30T03:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-07T03:00:00.000Z');
  });

  it('conta os dias que faltam depois de hoje', () => {
    expect(daysLeft({ start: '2026-11-30', end: '2026-12-06' }, now)).toBe(2);
    expect(daysLeft({ start: '2026-12-10', end: '2026-12-12' }, now)).toBe(3);
    expect(daysLeft({ start: '2026-11-01', end: '2026-11-10' }, now)).toBe(0);
  });

  it('aceita metas realistas e recusa as impossíveis', () => {
    expect(validateGoal({ metric: 'STUDY_MINUTES', target: 600, period: 'WEEKLY' }, now)).toBeNull();
    expect(validateGoal({ metric: 'STUDY_DAYS', target: 8, period: 'WEEKLY' }, now)).toMatch(/vai até 7/);
    expect(validateGoal({ metric: 'ESSAYS', target: 15, period: 'WEEKLY' }, now)).toMatch(/vai até 14/);
    expect(validateGoal({ metric: 'QUESTIONS', target: 0, period: 'WEEKLY' }, now)).toMatch(/maior que zero/);
    expect(validateGoal({ metric: 'XP', target: 1, period: 'WEEKLY' }, now)).toMatch(/Tipo/);
  });

  it('valida as datas da meta personalizada', () => {
    const ok = { metric: 'QUESTIONS', target: 100, period: 'CUSTOM' };
    expect(validateGoal({ ...ok, startDate: '2026-12-04', endDate: '2026-12-20' }, now)).toBeNull();
    expect(validateGoal({ ...ok }, now)).toMatch(/datas/);
    expect(validateGoal({ ...ok, startDate: '2026-02-30', endDate: '2026-12-20' }, now)).toMatch(/datas/);
    expect(validateGoal({ ...ok, startDate: '2026-11-01', endDate: '2026-12-03' }, now)).toMatch(/já passou/);
    expect(validateGoal({ ...ok, startDate: '2026-12-10', endDate: '2026-12-05' }, now)).toMatch(/antes/);
    expect(validateGoal({ ...ok, startDate: '2026-12-04', endDate: '2027-01-10' }, now)).toMatch(/31 dias/);
    expect(validateGoal({ ...ok, startDate: '2027-01-20', endDate: '2027-01-25' }, now)).toMatch(/até 30 dias/);
  });

  it('soma o estudo com teto de 10 h por dia e conta dias com 15 min ou mais', () => {
    const w = { start: '2026-11-30', end: '2026-12-06' };
    const logs = [
      { endTime: new Date('2026-12-01T15:00:00Z'), durationMinutes: 400 },
      { endTime: new Date('2026-12-01T20:00:00Z'), durationMinutes: 400 }, // mesmo dia: fica em 600
      { endTime: new Date('2026-12-02T15:00:00Z'), durationMinutes: 10 }, // não conta como dia
      { endTime: new Date('2026-12-03T15:00:00Z'), durationMinutes: 30 },
      { endTime: new Date('2026-11-29T15:00:00Z'), durationMinutes: 90 }, // fora da semana
    ];
    expect(studyProgress(logs, w)).toEqual({ minutes: 640, days: 2 });
  });
});
