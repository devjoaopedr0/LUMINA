import { brtDayStart } from '../notifications/notification-rules';

/** Números do resumo semanal. Só entra o que foi registrado de verdade. */
export interface WeeklyNumbers {
  minutes: number;
  answered: number;
  correct: number;
  previousAnswered: number;
  previousCorrect: number;
  simulations: number;
  flashcards: number;
  pendingReviews: number;
  subjects: string[];
}

/** Com menos respostas que isso, comparar percentuais engana. */
export const MIN_ANSWERS_TO_COMPARE = 10;

const DAY_MS = 24 * 3600_000;

export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (!hours) return `${minutes} min`;
  return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
}

export function hasEnoughForSummary(n: WeeklyNumbers): boolean {
  return n.minutes >= 10 || n.answered >= 5 || n.simulations > 0 || n.flashcards >= 5;
}

/** O que está zerado fica de fora: o resumo não serve para cobrar. */
export function weeklyFacts(n: WeeklyNumbers): { label: string; value: string }[] {
  const pct = (correct: number, total: number) => Math.round((correct / total) * 100);
  const facts: { label: string; value: string }[] = [];
  if (n.minutes) facts.push({ label: 'Tempo de estudo', value: formatMinutes(n.minutes) });
  if (n.answered) facts.push({ label: 'Questões respondidas', value: String(n.answered) });
  if (n.answered >= MIN_ANSWERS_TO_COMPARE) facts.push({ label: 'Acerto nas questões', value: `${pct(n.correct, n.answered)}%` });
  if (n.answered >= MIN_ANSWERS_TO_COMPARE && n.previousAnswered >= MIN_ANSWERS_TO_COMPARE) {
    facts.push({ label: 'Acerto na semana anterior', value: `${pct(n.previousCorrect, n.previousAnswered)}%` });
  }
  if (n.simulations) facts.push({ label: 'Simulados e atividades entregues', value: String(n.simulations) });
  if (n.flashcards) facts.push({ label: 'Revisões de flashcards', value: String(n.flashcards) });
  if (n.subjects.length) facts.push({ label: 'Matérias mais praticadas', value: n.subjects.join(', ') });
  if (n.pendingReviews) facts.push({ label: 'Revisões para fazer', value: String(n.pendingReviews) });
  return facts;
}

/** Início (segunda, 0h de Brasília) da última semana já encerrada. */
export function lastWeekStart(now: Date): Date {
  const today = brtDayStart(now);
  const weekday = new Date(today.getTime() - 3 * 3600_000).getUTCDay();
  return new Date(today.getTime() - (((weekday + 6) % 7) + 7) * DAY_MS);
}

export function isMondayBrt(now: Date): boolean {
  return new Date(now.getTime() - 3 * 3600_000).getUTCDay() === 1;
}
