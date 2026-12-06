import { describe, expect, it } from 'vitest';
import { achievements, activeDays, levelFor, streaks, weeklyMissions, xpForLevel, xpFrom } from './gamification-rules';

const now = new Date('2026-12-05T15:00:00Z'); // sábado, 12h em Brasília

describe('gamificação: regras', () => {
  it('XP soma questões, estudo com teto diário, simulados, redações e flashcards', () => {
    const xp = xpFrom({
      questionsAnswered: 10, questionsCorrect: 6,
      minutesByDay: new Map([['2026-12-01', 900], ['2026-12-02', 10]]), // 900 vira 600; 10 min não é dia de estudo
      simulationsSubmitted: 1, essaysCorrected: 2, flashcardsReviewed: 7,
    });
    expect(xp).toEqual({ questions: 26, study: 60 + 20 + 1, simulations: 30, essays: 100, flashcards: 7, total: 26 + 81 + 30 + 100 + 7 });
  });

  it('níveis crescem aos poucos', () => {
    expect([1, 2, 3, 4].map(xpForLevel)).toEqual([0, 100, 300, 600]);
    expect(levelFor(0)).toEqual({ level: 1, current: 0, needed: 100 });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toEqual({ level: 2, current: 0, needed: 200 });
    expect(levelFor(650)).toEqual({ level: 4, current: 50, needed: 400 });
  });

  it('dia ativo: 15 min de estudo ou 5 questões', () => {
    const days = activeDays(new Map([['2026-12-01', 15], ['2026-12-02', 14]]), new Map([['2026-12-02', 4], ['2026-12-03', 5]]));
    expect([...days].sort()).toEqual(['2026-12-01', '2026-12-03']);
  });

  it('a sequência não quebra antes do dia acabar e guarda a maior', () => {
    const days = new Set(['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-12-03', '2026-12-04']);
    expect(streaks(days, now)).toEqual({ current: 2, longest: 4, activeToday: false });
    days.add('2026-12-05');
    expect(streaks(days, now)).toEqual({ current: 3, longest: 4, activeToday: true });
    expect(streaks(new Set(['2026-12-02']), now).current).toBe(0);
  });

  it('missões da semana mostram progresso limitado ao alvo', () => {
    const missions = weeklyMissions({ studyDays: 5, questions: 20, simulations: 0, flashcards: 20, essays: 1 });
    expect(missions.filter((m) => m.done).map((m) => m.code)).toEqual(['STUDY_DAYS_4', 'FLASHCARDS_20', 'ESSAY_1']);
    expect(missions[0].progress).toBe(4);
  });

  it('conquistas por questões, constância, domínio, evolução, redação e simulados', () => {
    const list = achievements({ questionsAnswered: 120, longestStreak: 7, topicsMastered: 1, topicsRecovered: 0, bestEssayScore: 760, simulationsSubmitted: 5 });
    const earned = list.filter((a) => a.earned).map((a) => a.code);
    expect(earned).toEqual(['QUESTIONS_100', 'STREAK_3', 'STREAK_7', 'MASTERY_1', 'ESSAY_700', 'SIMULATION_1', 'SIMULATION_5']);
    expect(list.find((a) => a.code === 'QUESTIONS_500')).toMatchObject({ earned: false, progress: 120, target: 500 });
    expect(new Set(list.map((a) => a.category))).toEqual(new Set(['QUESTOES', 'CONSTANCIA', 'DOMINIO', 'EVOLUCAO', 'REDACAO', 'SIMULADOS']));
  });
});
