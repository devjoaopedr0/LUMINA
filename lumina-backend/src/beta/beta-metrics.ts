/**
 * Funil de ativação e retenção do beta (docs/BETA_OBSERVABILIDADE.md).
 * Funções puras: o serviço busca os dados e estas calculam os números.
 */

/** Marcos que a tela manda (POST /events). Nada de texto livre. */
export const PRODUCT_EVENTS = [
  'onboarding_started',
  'onboarding_step',
  'onboarding_completed',
  'onboarding_skipped',
  'next_step_shown',
  'next_step_clicked',
  'feedback_opened',
] as const;
export type ProductEventName = (typeof PRODUCT_EVENTS)[number];

export const PRODUCT_EVENT_LABEL: Record<ProductEventName, string> = {
  onboarding_started: 'Começou o primeiro acesso',
  onboarding_step: 'Avançou um passo do primeiro acesso',
  onboarding_completed: 'Concluiu o primeiro acesso',
  onboarding_skipped: 'Pulou o primeiro acesso',
  next_step_shown: 'Viu o "Próximo passo"',
  next_step_clicked: 'Clicou no "Próximo passo"',
  feedback_opened: 'Abriu o feedback',
};

const SLUG = /^[a-z0-9_-]{1,40}$/;

/**
 * Detalhe aceito num evento: o passo (um identificador curto) e a tela, só o
 * caminho, sem parâmetros nem ids (que poderiam identificar conteúdo).
 */
export function cleanEventProps(raw: unknown): { step?: string; page?: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const { step, page } = raw as Record<string, unknown>;
  const out: { step?: string; page?: string } = {};
  if (typeof step === 'string' && SLUG.test(step)) out.step = step;
  if (typeof page === 'string') {
    const path = page.split(/[?#]/)[0].slice(0, 100);
    if (/^\/[\w\-/]*$/.test(path)) out.page = path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id');
  }
  return Object.keys(out).length ? out : null;
}

/** Ações que contam como "usou de verdade" (ativação). */
export const CORE_STEPS = ['question', 'simulation', 'essay'] as const;
export const FUNNEL_STEPS = ['schedule', 'question', 'simulation', 'essay', 'luminia'] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export const FUNNEL_LABEL: Record<FunnelStep, string> = {
  schedule: 'Montou o cronograma',
  question: 'Respondeu uma questão',
  simulation: 'Entregou um simulado',
  essay: 'Enviou uma redação',
  luminia: 'Conversou com a LuminIA',
};

/** Prazo para a ativação: alguma ação principal até 7 dias depois do cadastro. */
export const ACTIVATION_DAYS = 7;
/** Semanas de retenção mostradas (semana 1 = do 7º ao 13º dia depois do cadastro). */
export const RETENTION_WEEKS = [1, 2, 4] as const;

const DAY = 24 * 3600_000;

export interface CohortStudent {
  id: string;
  createdAt: Date;
}

export interface MetricsInput {
  now: Date;
  days: number;
  /** Alunos cadastrados no período (sem as contas de teste). */
  students: CohortStudent[];
  /** Primeira vez de cada passo, por aluno. */
  firsts: Record<FunnelStep, Map<string, Date>>;
  /** Momentos de uso (registro de acessos), por aluno. */
  activity: Map<string, Date[]>;
  /** Pessoas distintas por marco (POST /events) no período. */
  events: { name: string; users: number }[];
  /** Alunos com algum uso nos últimos 7 e 30 dias (todos, não só os novos). */
  active: { last7: number; last30: number };
}

export interface BetaMetrics {
  days: number;
  signups: number;
  activation: { activated: number; rate: number | null; withinDays: number };
  funnel: { step: FunnelStep; label: string; users: number; rate: number | null; medianHoursToFirst: number | null }[];
  retention: {
    cohorts: { weekStart: string; size: number; weeks: Record<string, number | null> }[];
    overall: Record<string, number | null>;
  };
  events: { name: string; label: string; users: number }[];
  active: { last7: number; last30: number };
}

const ratio = (part: number, whole: number) => (whole ? Number((part / whole).toFixed(4)) : null);

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Segunda-feira da semana do cadastro, no horário de Brasília (UTC-3), como AAAA-MM-DD. */
export function weekStartOf(date: Date): string {
  const local = new Date(date.getTime() - 3 * 3600_000);
  const weekday = (local.getUTCDay() + 6) % 7;
  const monday = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - weekday));
  return monday.toISOString().slice(0, 10);
}

/**
 * O aluno voltou na semana `week` se usou o app entre os dias 7·week e
 * 7·week + 6 depois do cadastro. null quando essa semana ainda não terminou.
 */
export function activeInWeek(student: CohortStudent, moments: Date[] | undefined, week: number, now: Date): boolean | null {
  const start = student.createdAt.getTime() + 7 * week * DAY;
  const end = start + 7 * DAY;
  if (end > now.getTime()) return null;
  return (moments ?? []).some((m) => m.getTime() >= start && m.getTime() < end);
}

export function buildBetaMetrics(input: MetricsInput): BetaMetrics {
  const { students, firsts, activity, now } = input;

  const activated = students.filter((s) =>
    CORE_STEPS.some((step) => {
      const first = firsts[step].get(s.id);
      return !!first && first.getTime() - s.createdAt.getTime() <= ACTIVATION_DAYS * DAY;
    }),
  ).length;

  const funnel = FUNNEL_STEPS.map((step) => {
    const hours: number[] = [];
    for (const s of students) {
      const first = firsts[step].get(s.id);
      if (first) hours.push(Math.max(0, (first.getTime() - s.createdAt.getTime()) / 3600_000));
    }
    const mid = median(hours);
    return { step, label: FUNNEL_LABEL[step], users: hours.length, rate: ratio(hours.length, students.length), medianHoursToFirst: mid === null ? null : Number(mid.toFixed(1)) };
  });

  const byWeek = new Map<string, CohortStudent[]>();
  for (const s of students) {
    const key = weekStartOf(s.createdAt);
    byWeek.set(key, [...(byWeek.get(key) ?? []), s]);
  }
  const weekRate = (group: CohortStudent[], week: number) => {
    const known = group.map((s) => activeInWeek(s, activity.get(s.id), week, now)).filter((v): v is boolean => v !== null);
    return ratio(known.filter(Boolean).length, known.length);
  };
  const weeksOf = (group: CohortStudent[]) => Object.fromEntries(RETENTION_WEEKS.map((w) => [`w${w}`, weekRate(group, w)]));

  return {
    days: input.days,
    signups: students.length,
    activation: { activated, rate: ratio(activated, students.length), withinDays: ACTIVATION_DAYS },
    funnel,
    retention: {
      cohorts: [...byWeek.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([weekStart, group]) => ({ weekStart, size: group.length, weeks: weeksOf(group) })),
      overall: weeksOf(students),
    },
    events: PRODUCT_EVENTS.map((name) => ({ name, label: PRODUCT_EVENT_LABEL[name], users: input.events.find((e) => e.name === name)?.users ?? 0 })),
    active: input.active,
  };
}

/** Domínios das contas de teste, que ficam fora das métricas (BETA_METRICS_EXCLUDE_DOMAINS). */
export function excludedDomains(raw: string | undefined): string[] {
  const list = (raw ?? 'lumina.dev,lumina.app,lumina.internal')
    .split(',')
    .map((d) => d.trim().toLowerCase().replace(/^@/, ''))
    .filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d));
  return [...new Set(list)];
}

export function isExcludedEmail(email: string, domains: string[]): boolean {
  const lower = email.toLowerCase();
  return domains.some((d) => lower.endsWith(`@${d}`) || lower.endsWith(`.${d}`));
}
