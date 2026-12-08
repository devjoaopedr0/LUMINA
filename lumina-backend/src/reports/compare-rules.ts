/**
 * Comparação de desempenho (Fase 3, item 43). Funções puras.
 *
 * Regra de ouro: o aluno só é comparado com o próprio histórico. Turmas podem
 * ser comparadas entre si (só agregados). Nada aqui posiciona um aluno diante
 * dos colegas: nem ranking, nem média da turma ao lado da nota dele.
 */

/** Abaixo disso a porcentagem não é comparável (amostra pequena). */
export const MIN_ANSWERS_FOR_ACCURACY = 10;
export const MAX_CLASSES_COMPARED = 6;

export interface Delta {
  current: number | null;
  previous: number | null;
  /** current − previous; null se faltar um dos dois. */
  change: number | null;
  trend: 'up' | 'down' | 'same' | null;
}

/** Variação entre dois períodos. `tolerance` evita chamar 0,4 p.p. de melhora. */
export function delta(current: number | null, previous: number | null, tolerance = 1): Delta {
  if (current === null || previous === null) return { current, previous, change: null, trend: null };
  const change = Math.round((current - previous) * 10) / 10;
  return { current, previous, change, trend: Math.abs(change) < tolerance ? 'same' : change > 0 ? 'up' : 'down' };
}

/** Acerto só quando a amostra permite comparar. */
export function comparableAccuracy(accuracy: number | null, answers: number): number | null {
  return answers >= MIN_ANSWERS_FOR_ACCURACY ? accuracy : null;
}

/** Minutos por aluno ativo (quem fez algo no período); turma vazia = 0. */
export function perActive(total: number, active: number): number {
  return active > 0 ? Math.round(total / active) : 0;
}

export interface ClassSubjectInput {
  classId: string;
  subjects: Array<{ subject: string; attempts: number; accuracy: number | null }>;
}

/** Matriz matéria × turma, só com acerto comparável; matérias ordenadas por volume. */
export function subjectMatrix(classes: ClassSubjectInput[]) {
  const volume = new Map<string, number>();
  for (const c of classes) for (const s of c.subjects) volume.set(s.subject, (volume.get(s.subject) ?? 0) + s.attempts);
  const subjects = [...volume.entries()].sort((a, b) => b[1] - a[1]).map(([subject]) => subject);
  return subjects.map((subject) => ({
    subject,
    byClass: Object.fromEntries(
      classes.map((c) => {
        const row = c.subjects.find((s) => s.subject === subject);
        return [c.classId, row ? comparableAccuracy(row.accuracy, row.attempts) : null];
      }),
    ) as Record<string, number | null>,
  }));
}

// ------------------------------------------------- evolução individual

const DAY_MS = 24 * 3600_000;
const WEEK_MS = 7 * DAY_MS;
/** Domingo 00:00 em Brasília (UTC−3), para as semanas não cortarem a noite. */
const BRT_OFFSET_MS = 3 * 3600_000;

export interface AttemptPoint { at: Date; isCorrect: boolean }

/** Acerto semana a semana (mais antiga primeiro). Semana sem resposta tem acerto null. */
export function weeklySeries(attempts: AttemptPoint[], weeks: number, now: Date) {
  const local = new Date(now.getTime() - BRT_OFFSET_MS);
  const startOfWeek = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - local.getUTCDay()) + BRT_OFFSET_MS;
  const first = startOfWeek - (weeks - 1) * WEEK_MS;
  const buckets = Array.from({ length: weeks }, (_, i) => ({ weekStart: new Date(first + i * WEEK_MS).toISOString(), answered: 0, correct: 0 }));
  for (const a of attempts) {
    const index = Math.floor((a.at.getTime() - first) / WEEK_MS);
    if (index < 0 || index >= weeks) continue;
    buckets[index].answered += 1;
    if (a.isCorrect) buckets[index].correct += 1;
  }
  return buckets.map((b) => ({
    weekStart: b.weekStart,
    answered: b.answered,
    accuracy: b.answered ? Math.round((b.correct / b.answered) * 1000) / 10 : null,
  }));
}

export interface KeyedAccuracy { key: string; label: string; subject?: string; attempts: number; accuracy: number | null }

/** Qualquer recorte (matéria, assunto): atual × anterior, só com amostra nos dois. */
export function keyedEvolution(current: KeyedAccuracy[], previous: KeyedAccuracy[], minAttempts = 5) {
  const prev = new Map(previous.map((s) => [s.key, s]));
  return current
    .filter((s) => s.attempts >= minAttempts)
    .map((s) => {
      const p = prev.get(s.key);
      return { key: s.key, label: s.label, subject: s.subject, attempts: s.attempts, ...delta(s.accuracy, p && p.attempts >= minAttempts ? p.accuracy : null) };
    })
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
}

/** Agrupa respostas por uma chave e calcula o acerto. */
export function accuracyBy<T extends { isCorrect: boolean }>(rows: T[], keyOf: (row: T) => { key: string; label: string; subject?: string } | null): KeyedAccuracy[] {
  const map = new Map<string, KeyedAccuracy & { correct: number }>();
  for (const row of rows) {
    const k = keyOf(row);
    if (!k) continue;
    const item = map.get(k.key) ?? { ...k, attempts: 0, correct: 0, accuracy: null };
    item.attempts += 1;
    if (row.isCorrect) item.correct += 1;
    map.set(k.key, item);
  }
  return [...map.values()].map(({ correct, ...item }) => ({ ...item, accuracy: Math.round((correct / item.attempts) * 1000) / 10 }));
}

export const COMPETENCIES = ['C1', 'C2', 'C3', 'C4', 'C5'] as const;

/** Média de cada competência da redação (0–200) no período; null sem redação. */
export function competencyAverages(essays: Array<Record<string, unknown>>) {
  return Object.fromEntries(COMPETENCIES.map((c) => {
    const values = essays.map((e) => e[c]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return [c, values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null];
  })) as Record<(typeof COMPETENCIES)[number], number | null>;
}

/** Competências: atual × anterior. Tolerância de 10 pontos (meia faixa do ENEM é 20). */
export function competencyEvolution(current: Array<Record<string, unknown>>, previous: Array<Record<string, unknown>>) {
  const cur = competencyAverages(current);
  const prev = competencyAverages(previous);
  return COMPETENCIES.map((c) => ({ competency: c, ...delta(cur[c], prev[c], 10) }));
}

/**
 * Simulados em ordem, cada um comparado com o anterior do próprio aluno.
 * Tolerância de 3 p.p.: simulados diferentes variam naturalmente.
 */
export function simulationSequence(rows: Array<{ id: string; title: string; submittedAt: Date; correct: number; total: number }>) {
  const ordered = [...rows].sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
  let previous: number | null = null;
  return ordered.map((r) => {
    const accuracy = r.total > 0 ? Math.round((r.correct / r.total) * 1000) / 10 : null;
    const d = delta(accuracy, previous, 3);
    if (accuracy !== null) previous = accuracy;
    return { id: r.id, title: r.title, submittedAt: r.submittedAt.toISOString(), correct: r.correct, total: r.total, accuracy, change: d.change, trend: d.trend };
  });
}

/**
 * Leitura geral do período: evolução, estabilidade ou regressão. Usa o acerto
 * nas questões; sem amostra, o dos simulados; sem nenhum, null.
 */
export function overallTrend(questionAccuracy: Delta, simulationAccuracy: Delta): Delta['trend'] {
  return questionAccuracy.trend ?? simulationAccuracy.trend ?? null;
}

