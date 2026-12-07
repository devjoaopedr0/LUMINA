/** Fase 3: evolução individual e comparação de turmas (item 43), sala da turma (item 47) e avisos (item 51). */

export interface Delta {
  current: number | null;
  previous: number | null;
  change: number | null;
  trend: 'up' | 'down' | 'same' | null;
}

export interface ClassComparisonRow {
  id: string;
  name: string;
  studentCount: number;
  activeStudentCount: number;
  answers: number;
  accuracy: Delta;
  participationRate: Delta;
  minutesPerActive: Delta;
  submissions: Delta;
  studentsAtRisk: Delta;
}

export interface ClassComparison {
  period: { days: number; from: string; to: string; previousFrom: string };
  classes: ClassComparisonRow[];
  subjects: Array<{ subject: string; byClass: Record<string, number | null> }>;
}

export type Trend = Delta['trend'];

export interface KeyedDelta extends Delta {
  key: string;
  label: string;
  subject?: string;
  attempts: number;
}

/** Evolução individual: o aluno só com o próprio histórico. */
export interface StudentEvolution {
  student: { id: string; name: string };
  period: { days: number; from: string; to: string; previousFrom: string };
  overall: Trend;
  self: {
    questionAccuracy: Delta;
    questionsAnswered: Delta;
    simulationAccuracy: Delta;
    studyMinutes: Delta;
    essayAverage: Delta;
  };
  subjects: KeyedDelta[];
  topics: KeyedDelta[];
  competencies: Array<Delta & { competency: 'C1' | 'C2' | 'C3' | 'C4' | 'C5' }>;
  simulations: Array<{ id: string; title: string; submittedAt: string; correct: number; total: number; accuracy: number | null; change: number | null; trend: Trend }>;
  weekly: Array<{ weekStart: string; answered: number; accuracy: number | null }>;
}

export interface ReportScope {
  teacherClasses: Array<{ id: string; name: string }>;
  institution: { workspaceId: string; name: string; role: string } | null;
  institutionClasses: Array<{ id: string; name: string }>;
}

export type Presence = 'STUDYING' | 'PAUSED' | 'OFFLINE';

export interface ClassRoomParticipant {
  participantId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  presence: Presence;
  isMe: boolean;
  subject: string | null;
  studiedSeconds: number | null;
  ticking: boolean;
  activity: { correct: number; total: number } | null;
}

export interface ClassRoomState {
  serverTime: string;
  role: 'TEACHER' | 'STUDENT';
  /** false para coordenação e direção: acompanham, mas não conduzem a sala. */
  canControl?: boolean;
  class: { id: string; name: string; archived: boolean };
  subjects: Array<{ id: string; name: string }>;
  activities: Array<{ id: string; title: string; assessmentType: string; dueAt: string | null }>;
  mine: { participantId: string; sessionId: string; status: 'STUDYING' | 'PAUSED'; subjectId: string | null; subject: string | null; studiedSeconds: number; ticking: boolean } | null;
  elsewhere: { classId: string; className: string } | null;
  session: null | {
    id: string;
    title: string | null;
    openedBy: string;
    startedAt: string;
    durationSeconds: number;
    activity: null | { id: string; title: string; assessmentType: string; questionCount: number; submittedCount: number | null };
    classSize: number;
    presentCount: number;
    participants: ClassRoomParticipant[];
  };
  history: Array<{ id: string; title: string | null; startedAt: string; endedAt: string | null; durationSeconds: number; participantCount: number; averageMinutes: number | null; myMinutes: number | null }>;
  loggedMinutes?: number;
}

export interface BroadcastTargets {
  classes: Array<{ id: string; name: string }>;
  institution: { id: string; name: string } | null;
  dailyLimit: number;
}

/** "+7 p.p.", "−3 p.p.", "+25 min"; null vira "—". */
export function formatChange(change: number | null, unit: 'pp' | 'min' | 'count' | 'points'): string {
  if (change === null) return '—';
  const sign = change > 0 ? '+' : change < 0 ? '−' : '±';
  const abs = Math.abs(change);
  const value = Number.isInteger(abs) ? String(abs) : abs.toFixed(1).replace('.', ',');
  const suffix = unit === 'pp' ? ' p.p.' : unit === 'min' ? ' min' : unit === 'points' ? ' pts' : '';
  return `${sign}${value}${suffix}`;
}

/** Cor da variação. Em "alunos em risco", subir é ruim (`lowerIsBetter`). */
export function trendTone(trend: Delta['trend'], lowerIsBetter = false): 'good' | 'bad' | 'neutral' {
  if (!trend || trend === 'same') return 'neutral';
  const good = trend === 'up' ? !lowerIsBetter : lowerIsBetter;
  return good ? 'good' : 'bad';
}

/** "62%", "—". */
export function pct(value: number | null): string {
  return value === null ? '—' : `${Number.isInteger(value) ? value : value.toFixed(1).replace('.', ',')}%`;
}

/** Evolução, estabilidade ou regressão: o rótulo da tendência do próprio aluno. */
export function trendLabel(trend: Trend): string {
  if (trend === 'up') return 'Evolução';
  if (trend === 'down') return 'Regressão';
  if (trend === 'same') return 'Estabilidade';
  return 'Sem dados para comparar';
}

/** Frase do período, sempre em relação ao próprio histórico (`own`: o aluno lendo a própria). */
export function overallText(trend: Trend, days: number, own = true): string {
  const before = `os ${days} dias anteriores`;
  if (trend === 'up') return own ? `Você está evoluindo em relação a${before}.` : `O aluno está evoluindo em relação a${before}.`;
  if (trend === 'down') return own ? `Seu acerto caiu em relação a${before}. Vale rever os assuntos que caíram.` : `O acerto caiu em relação a${before}. Vale rever com o aluno os assuntos que caíram.`;
  if (trend === 'same') return own ? `Seu desempenho está estável em relação a${before}.` : `O desempenho está estável em relação a${before}.`;
  return 'Ainda não há respostas suficientes nos dois períodos para comparar.';
}

export const COMPETENCY_NAMES: Record<'C1' | 'C2' | 'C3' | 'C4' | 'C5', string> = {
  C1: 'Norma culta',
  C2: 'Tema e repertório',
  C3: 'Argumentação',
  C4: 'Coesão',
  C5: 'Proposta de intervenção',
};
