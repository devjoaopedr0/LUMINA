/**
 * Gamificação pessoal do aluno (itens 44 e 45). Funções puras.
 *
 * Tudo é calculado na leitura, a partir do que o aluno já fez no app: não há
 * XP guardado que possa sair de sincronia. Nada é comparado com colegas.
 *
 * Saúde antes de volume, como no Groups: tempo de estudo vale no máximo 10 h
 * por dia, e um dia "com estudo" pede pelo menos 15 min (ou 5 questões).
 */
import { dayKey } from '../groups/group-rules';
import { ENGAGEMENT_RULES } from '../groups/engagement-rules';

export const XP_RULES = {
  questionAnswered: 2,
  questionCorrectBonus: 1,
  studyDay: 20,
  /** 1 XP a cada 10 minutos, com o teto diário de tempo. */
  minutesPerXp: 10,
  simulationSubmitted: 30,
  essayCorrected: 50,
  flashcardReviewed: 1,
} as const;

/** Um dia conta na sequência com 15 min de estudo ou 5 questões respondidas. */
export const STREAK_MIN_QUESTIONS = 5;

export interface Totals {
  questionsAnswered: number;
  questionsCorrect: number;
  /** Minutos por dia (AAAA-MM-DD), já somados. */
  minutesByDay: Map<string, number>;
  simulationsSubmitted: number;
  essaysCorrected: number;
  flashcardsReviewed: number;
}

export interface XpBreakdown {
  questions: number;
  study: number;
  simulations: number;
  essays: number;
  flashcards: number;
  total: number;
}

export function xpFrom(t: Totals): XpBreakdown {
  let study = 0;
  for (const minutes of t.minutesByDay.values()) {
    const capped = Math.min(ENGAGEMENT_RULES.dailyCapMinutes, minutes);
    study += Math.floor(capped / XP_RULES.minutesPerXp);
    if (capped >= ENGAGEMENT_RULES.minMinutesPerDay) study += XP_RULES.studyDay;
  }
  const questions = t.questionsAnswered * XP_RULES.questionAnswered + t.questionsCorrect * XP_RULES.questionCorrectBonus;
  const simulations = t.simulationsSubmitted * XP_RULES.simulationSubmitted;
  const essays = t.essaysCorrected * XP_RULES.essayCorrected;
  const flashcards = t.flashcardsReviewed * XP_RULES.flashcardReviewed;
  return { questions, study, simulations, essays, flashcards, total: questions + study + simulations + essays + flashcards };
}

/** XP acumulado para chegar ao nível n (nível 1 = 0, 2 = 100, 3 = 300, 4 = 600...). */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1);
}

export interface LevelInfo {
  level: number;
  /** XP dentro do nível atual. */
  current: number;
  /** XP que o nível atual pede, do começo ao próximo. */
  needed: number;
}

export function levelFor(xp: number): LevelInfo {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  const start = xpForLevel(level);
  return { level, current: xp - start, needed: xpForLevel(level + 1) - start };
}

function shiftDay(key: string, delta: number): string {
  const d = new Date(`${key}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Dias com atividade: estudo de 15 min ou mais, ou 5 questões ou mais. */
export function activeDays(minutesByDay: Map<string, number>, questionsByDay: Map<string, number>): Set<string> {
  const out = new Set<string>();
  for (const [day, minutes] of minutesByDay) if (minutes >= ENGAGEMENT_RULES.minMinutesPerDay) out.add(day);
  for (const [day, count] of questionsByDay) if (count >= STREAK_MIN_QUESTIONS) out.add(day);
  return out;
}

/** Sequência atual (hoje ainda sem atividade não quebra: vale até ontem) e a maior. */
export function streaks(days: Set<string>, now: Date): { current: number; longest: number; activeToday: boolean } {
  const today = dayKey(now);
  const activeToday = days.has(today);
  let current = 0;
  for (let k = activeToday ? today : shiftDay(today, -1); days.has(k); k = shiftDay(k, -1)) current++;
  let longest = 0;
  for (const day of days) {
    if (days.has(shiftDay(day, -1))) continue; // só começa a contar no primeiro dia de cada sequência
    let run = 0;
    for (let k = day; days.has(k); k = shiftDay(k, 1)) run++;
    longest = Math.max(longest, run);
  }
  return { current, longest, activeToday };
}

export interface WeekCounts {
  studyDays: number;
  questions: number;
  simulations: number;
  flashcards: number;
  essays: number;
}

export interface Mission {
  code: string;
  title: string;
  progress: number;
  target: number;
  done: boolean;
}

/** Missões da semana (segunda a domingo). Pequenas e possíveis. */
export function weeklyMissions(w: WeekCounts): Mission[] {
  const m = (code: string, title: string, progress: number, target: number): Mission => ({ code, title, progress: Math.min(progress, target), target, done: progress >= target });
  return [
    m('STUDY_DAYS_4', 'Estudar em 4 dias da semana', w.studyDays, 4),
    m('QUESTIONS_50', 'Responder 50 questões', w.questions, 50),
    m('SIMULATION_1', 'Entregar 1 simulado', w.simulations, 1),
    m('FLASHCARDS_20', 'Revisar 20 flashcards', w.flashcards, 20),
    m('ESSAY_1', 'Enviar 1 redação para correção', w.essays, 1),
  ];
}

export interface AchievementInput {
  questionsAnswered: number;
  longestStreak: number;
  topicsMastered: number;
  topicsRecovered: number;
  bestEssayScore: number | null;
  simulationsSubmitted: number;
}

export type AchievementCategory = 'QUESTOES' | 'CONSTANCIA' | 'DOMINIO' | 'EVOLUCAO' | 'REDACAO' | 'SIMULADOS';

export interface Achievement {
  code: string;
  category: AchievementCategory;
  title: string;
  description: string;
  earned: boolean;
  /** Progresso até a conquista, para mostrar "faltam X". */
  progress: number;
  target: number;
}

export function achievements(i: AchievementInput): Achievement[] {
  const a = (code: string, category: AchievementCategory, title: string, description: string, progress: number, target: number): Achievement => ({
    code, category, title, description, earned: progress >= target, progress: Math.min(progress, target), target,
  });
  const essay = i.bestEssayScore ?? 0;
  return [
    a('QUESTIONS_100', 'QUESTOES', 'Primeiras 100', 'Respondeu 100 questões.', i.questionsAnswered, 100),
    a('QUESTIONS_500', 'QUESTOES', 'Ritmo de prova', 'Respondeu 500 questões.', i.questionsAnswered, 500),
    a('QUESTIONS_1000', 'QUESTOES', 'Mil questões', 'Respondeu 1.000 questões.', i.questionsAnswered, 1000),
    a('STREAK_3', 'CONSTANCIA', 'Começando o hábito', 'Estudou 3 dias seguidos.', i.longestStreak, 3),
    a('STREAK_7', 'CONSTANCIA', 'Uma semana inteira', 'Estudou 7 dias seguidos.', i.longestStreak, 7),
    a('STREAK_30', 'CONSTANCIA', 'Um mês de constância', 'Estudou 30 dias seguidos.', i.longestStreak, 30),
    a('MASTERY_1', 'DOMINIO', 'Primeiro domínio', 'Dominou um assunto no mapa de domínio.', i.topicsMastered, 1),
    a('MASTERY_10', 'DOMINIO', 'Dez assuntos dominados', 'Dominou 10 assuntos.', i.topicsMastered, 10),
    a('RECOVERED_1', 'EVOLUCAO', 'Virada', 'Dominou um assunto que estava precisando de reforço.', i.topicsRecovered, 1),
    a('RECOVERED_5', 'EVOLUCAO', 'Cinco viradas', 'Recuperou 5 assuntos que precisavam de reforço.', i.topicsRecovered, 5),
    a('ESSAY_700', 'REDACAO', 'Redação 700+', 'Tirou 700 ou mais numa redação corrigida.', essay, 700),
    a('ESSAY_900', 'REDACAO', 'Redação 900+', 'Tirou 900 ou mais numa redação corrigida.', essay, 900),
    a('SIMULATION_1', 'SIMULADOS', 'Primeiro simulado', 'Entregou um simulado.', i.simulationsSubmitted, 1),
    a('SIMULATION_5', 'SIMULADOS', 'Cinco simulados', 'Entregou 5 simulados.', i.simulationsSubmitted, 5),
    a('SIMULATION_20', 'SIMULADOS', 'Vinte simulados', 'Entregou 20 simulados.', i.simulationsSubmitted, 20),
  ];
}

/** Soma minutos por dia (fuso de Brasília). */
export function minutesPerDay(logs: { endTime: Date; durationMinutes: number }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const log of logs) {
    if (log.durationMinutes <= 0) continue;
    const key = dayKey(log.endTime);
    out.set(key, (out.get(key) ?? 0) + log.durationMinutes);
  }
  return out;
}

/** Conta ocorrências por dia (fuso de Brasília). */
export function countPerDay(dates: Date[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of dates) {
    const key = dayKey(d);
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return out;
}
