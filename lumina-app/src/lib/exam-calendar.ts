/**
 * Calendário de provas do aluno. As datas de vestibulares vêm de um catálogo
 * no servidor: confirmadas pela banca (com link da fonte) ou previstas pelo
 * padrão dos anos anteriores. A prova marcada guarda a chave do catálogo, então
 * a data muda sozinha quando a banca confirma.
 * Sem dependências de runtime do app: testado direto no Node (test/calendario-provas.check.ts).
 */
import type { EveExam } from './eve-review.ts';

export type ExamDateStatus = 'CONFIRMADA' | 'PREVISTA';

export interface CatalogExam {
  key: string;
  phaseId: string;
  title: string;
  description: string;
  date: string;
  endDate: string | null;
  status: ExamDateStatus;
  source: string | null;
  focus: EveExam;
}

export interface StudentExam {
  id: string;
  title: string;
  description: string | null;
  date: string;
  endDate: string | null;
  status: ExamDateStatus | 'PROPRIA';
  source: string | null;
  catalogKey: string | null;
  focus: EveExam;
  daysLeft: number;
  dateChanged: boolean;
}

export type AddExamPayload = { catalogKey: string } | { title: string; date: string };

export const STATUS_LABEL: Record<StudentExam['status'], string> = {
  CONFIRMADA: 'Data confirmada',
  PREVISTA: 'Data prevista',
  PROPRIA: 'Marcada por você',
};

/** 07/11/2027 */
export function formatDay(day: string): string {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
}

/** "07/11/2027" ou "06/12 e 07/12/2026". */
export function formatExamDays(exam: Pick<StudentExam, 'date' | 'endDate'>): string {
  if (!exam.endDate || exam.endDate === exam.date) return formatDay(exam.date);
  const [, m, d] = exam.date.split('-');
  return `${d}/${m} a ${formatDay(exam.endDate)}`;
}

export function countdownLabel(daysLeft: number, ongoing = false): string {
  if (ongoing) return 'Acontecendo agora';
  if (daysLeft < 0) return 'Já aconteceu';
  if (daysLeft === 0) return 'É hoje';
  if (daysLeft === 1) return 'É amanhã';
  return `Faltam ${daysLeft} dias`;
}

/** Ainda não terminou no dia de hoje. */
export function isUpcoming(exam: Pick<StudentExam, 'date' | 'endDate'>, today: string): boolean {
  return (exam.endDate ?? exam.date) >= today;
}

export function isOngoing(exam: Pick<StudentExam, 'date' | 'endDate'>, today: string): boolean {
  return exam.date < today && (exam.endDate ?? exam.date) >= today;
}

/** A próxima prova marcada (hoje conta). */
export function nextExam<T extends Pick<StudentExam, 'date' | 'endDate'>>(exams: T[], today: string): T | null {
  return [...exams].filter((e) => isUpcoming(e, today)).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}

/** Provas do catálogo que o aluno ainda não marcou. */
export function catalogOptions(catalog: CatalogExam[], mine: Pick<StudentExam, 'catalogKey'>[]): CatalogExam[] {
  const taken = new Set(mine.map((e) => e.catalogKey).filter(Boolean));
  return catalog.filter((e) => !taken.has(e.key));
}

function shift(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Dia (AAAA-MM-DD) → nomes das provas daquele dia, incluindo os dias seguintes de provas longas. */
export function examsByDay(exams: Pick<StudentExam, 'title' | 'date' | 'endDate'>[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const exam of exams) {
    const last = exam.endDate && exam.endDate > exam.date ? exam.endDate : exam.date;
    for (let day = exam.date, guard = 0; day <= last && guard < 10; day = shift(day, 1), guard++) {
      map.set(day, [...(map.get(day) ?? []), exam.title]);
    }
  }
  return map;
}
