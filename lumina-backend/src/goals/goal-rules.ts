/**
 * Metas pessoais do aluno (item 52). Funções puras: período, limites e progresso.
 *
 * Saúde antes de volume, como no Groups: cada dia conta no máximo 10 h, um dia
 * "com estudo" pede pelo menos 15 min e os limites das metas são realistas.
 */
import { dayKey } from '../groups/group-rules';
import { ENGAGEMENT_RULES, keysBetween } from '../groups/engagement-rules';

export const GOAL_METRICS = ['STUDY_MINUTES', 'STUDY_DAYS', 'QUESTIONS', 'ESSAYS'] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];
export const GOAL_PERIODS = ['WEEKLY', 'CUSTOM'] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];

export const GOAL_RULES = {
  /** Metas ativas ao mesmo tempo. */
  maxActive: 5,
  /** Duração de uma meta com datas próprias. */
  customMaxDays: 31,
  /** Até quantos dias à frente uma meta pode começar. */
  maxStartAheadDays: 30,
  /** Alvo máximo por dia do período (o mínimo é 1). */
  maxPerDay: {
    STUDY_MINUTES: ENGAGEMENT_RULES.dailyCapMinutes,
    STUDY_DAYS: 1,
    QUESTIONS: 300,
    ESSAYS: 2,
  } satisfies Record<GoalMetric, number>,
} as const;

function shiftDay(key: string, delta: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Segunda a domingo da semana de `now`, no fuso de Brasília. */
export function currentWeek(now: Date): { start: string; end: string } {
  const today = dayKey(now);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = domingo
  const start = shiftDay(today, -((weekday + 6) % 7));
  return { start, end: shiftDay(start, 6) };
}

export interface GoalWindow {
  start: string;
  end: string;
}

export function goalWindow(goal: { period: string; startDate: string | null; endDate: string | null }, now: Date): GoalWindow {
  if (goal.period === 'CUSTOM' && goal.startDate && goal.endDate) return { start: goal.startDate, end: goal.endDate };
  return currentWeek(now);
}

/** Início (inclusive) e fim (exclusive) do período em instantes reais. Brasília é UTC−3 o ano todo. */
export function windowRange(w: GoalWindow): { from: Date; to: Date } {
  return { from: new Date(`${w.start}T00:00:00-03:00`), to: new Date(`${shiftDay(w.end, 1)}T00:00:00-03:00`) };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Valida uma meta nova. Devolve a mensagem do problema, ou null se estiver certa. */
export function validateGoal(input: { metric: string; target: number; period: string; startDate?: string | null; endDate?: string | null }, now: Date): string | null {
  if (!GOAL_METRICS.includes(input.metric as GoalMetric)) return 'Tipo de meta inválido.';
  if (!GOAL_PERIODS.includes(input.period as GoalPeriod)) return 'Período inválido.';
  if (!Number.isInteger(input.target) || input.target < 1) return 'O alvo precisa ser um número inteiro maior que zero.';
  let days = 7;
  if (input.period === 'CUSTOM') {
    const { startDate: start, endDate: end } = input;
    if (!start || !end || !DATE.test(start) || !DATE.test(end) || shiftDay(start, 0) !== start || shiftDay(end, 0) !== end) {
      return 'Informe as datas de início e de fim.';
    }
    const today = dayKey(now);
    if (end < today) return 'A data de fim já passou.';
    if (start > shiftDay(today, GOAL_RULES.maxStartAheadDays)) return `A meta pode começar em até ${GOAL_RULES.maxStartAheadDays} dias.`;
    if (end < start) return 'A data de fim vem antes da de início.';
    days = keysBetween(start, end).length;
    if (days > GOAL_RULES.customMaxDays) return `Uma meta dura no máximo ${GOAL_RULES.customMaxDays} dias.`;
  }
  const max = GOAL_RULES.maxPerDay[input.metric as GoalMetric] * days;
  if (input.target > max) return `Para esse período, o alvo vai até ${max}. Metas possíveis ajudam mais que metas enormes.`;
  return null;
}

/** Dias que faltam depois de hoje (o período inteiro, se ainda não começou). */
export function daysLeft(w: GoalWindow, now: Date): number {
  const today = dayKey(now);
  if (today > w.end) return 0;
  const from = today < w.start ? w.start : shiftDay(today, 1);
  return from > w.end ? 0 : keysBetween(from, w.end).length;
}

export interface StudyLog {
  endTime: Date;
  durationMinutes: number;
}

/** Minutos (com teto diário) e dias com estudo dentro do período. */
export function studyProgress(logs: StudyLog[], w: GoalWindow): { minutes: number; days: number } {
  const byDay = new Map<string, number>();
  for (const log of logs) {
    if (log.durationMinutes <= 0) continue;
    const key = dayKey(log.endTime);
    if (key < w.start || key > w.end) continue;
    byDay.set(key, Math.min(ENGAGEMENT_RULES.dailyCapMinutes, (byDay.get(key) ?? 0) + log.durationMinutes));
  }
  let minutes = 0;
  let days = 0;
  for (const value of byDay.values()) {
    minutes += value;
    if (value >= ENGAGEMENT_RULES.minMinutesPerDay) days++;
  }
  return { minutes, days };
}
