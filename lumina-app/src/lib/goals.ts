/** Metas pessoais do aluno (item 52): tipos da API e textos da tela. */
export type GoalMetric = 'STUDY_MINUTES' | 'STUDY_DAYS' | 'QUESTIONS' | 'ESSAYS';
export type GoalPeriod = 'WEEKLY' | 'CUSTOM';

export interface PersonalGoal {
  id: string;
  metric: GoalMetric;
  target: number;
  period: GoalPeriod;
  start: string;
  end: string;
  progress: number;
  done: boolean;
  daysLeft: number;
  finished: boolean;
}

export interface CreateGoalPayload {
  metric: GoalMetric;
  target: number;
  period: GoalPeriod;
  startDate?: string;
  endDate?: string;
}

export const GOAL_METRIC_INFO: Record<GoalMetric, { label: string; unit: string; hint: string; suggestion: number }> = {
  STUDY_MINUTES: { label: 'Tempo de estudo', unit: 'min', hint: 'Conta o tempo registrado no cronograma e nas sessões. Cada dia vale no máximo 10 h.', suggestion: 600 },
  STUDY_DAYS: { label: 'Dias estudados', unit: 'dias', hint: 'Um dia conta quando você estuda pelo menos 15 minutos.', suggestion: 5 },
  QUESTIONS: { label: 'Questões respondidas', unit: 'questões', hint: 'Soma o banco de questões e os simulados entregues.', suggestion: 100 },
  ESSAYS: { label: 'Redações corrigidas', unit: 'redações', hint: 'Cada redação enviada para correção conta uma vez no período.', suggestion: 1 },
};

export function formatGoalAmount(metric: GoalMetric, value: number): string {
  if (metric === 'STUDY_MINUTES') {
    const h = Math.floor(value / 60);
    const m = value % 60;
    return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  }
  const unit = GOAL_METRIC_INFO[metric].unit;
  return `${value} ${value === 1 ? unit.replace(/ões$/, 'ão').replace(/s$/, '') : unit}`;
}

export function goalPercent(goal: Pick<PersonalGoal, 'progress' | 'target'>): number {
  return Math.min(100, Math.round((goal.progress / goal.target) * 100));
}

const dateBr = (key: string) => key.split('-').reverse().slice(0, 2).join('/');

export function goalPeriodLabel(goal: Pick<PersonalGoal, 'period' | 'start' | 'end'>): string {
  return goal.period === 'WEEKLY' ? `Semana de ${dateBr(goal.start)} a ${dateBr(goal.end)}` : `De ${dateBr(goal.start)} a ${dateBr(goal.end)}`;
}

export function goalStatus(goal: PersonalGoal): string {
  if (goal.done) return 'Meta cumprida!';
  if (goal.finished) return 'Período encerrado. Que tal uma meta nova, do seu tamanho?';
  const missing = formatGoalAmount(goal.metric, goal.target - goal.progress);
  if (goal.daysLeft === 0) return `Hoje é o último dia: faltam ${missing}.`;
  return `Faltam ${missing}. O período termina em ${dateBr(goal.end)}.`;
}
