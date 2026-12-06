/** Gamificação pessoal (itens 44 e 45): tipos da API e textos da tela. */
export type AchievementCategory = 'QUESTOES' | 'CONSTANCIA' | 'DOMINIO' | 'EVOLUCAO' | 'REDACAO' | 'SIMULADOS';

export interface Achievement {
  code: string;
  category: AchievementCategory;
  title: string;
  description: string;
  earned: boolean;
  progress: number;
  target: number;
}

export interface Mission {
  code: string;
  title: string;
  progress: number;
  target: number;
  done: boolean;
}

export interface GamificationView {
  xp: { questions: number; study: number; simulations: number; essays: number; flashcards: number; total: number };
  level: { level: number; current: number; needed: number };
  streak: { current: number; longest: number; activeToday: boolean };
  week: { start: string; end: string; missions: Mission[] };
  achievements: Achievement[];
  rules: Record<string, number>;
}

export const CATEGORY_LABEL: Record<AchievementCategory, string> = {
  QUESTOES: 'Questões',
  CONSTANCIA: 'Constância',
  DOMINIO: 'Domínio de conteúdo',
  EVOLUCAO: 'Evolução',
  REDACAO: 'Redação',
  SIMULADOS: 'Simulados',
};

export const XP_SOURCES: { key: keyof Omit<GamificationView['xp'], 'total'>; label: string }[] = [
  { key: 'questions', label: 'Questões' },
  { key: 'study', label: 'Tempo de estudo' },
  { key: 'simulations', label: 'Simulados' },
  { key: 'essays', label: 'Redações' },
  { key: 'flashcards', label: 'Flashcards' },
];

export function levelPercent(level: GamificationView['level']): number {
  return Math.min(100, Math.round((level.current / Math.max(1, level.needed)) * 100));
}

export function streakMessage(streak: GamificationView['streak']): string {
  if (streak.current === 0) return 'Estude 15 minutos ou responda 5 questões hoje para começar uma sequência.';
  const dias = `${streak.current} ${streak.current === 1 ? 'dia' : 'dias'}`;
  if (streak.activeToday) return `${dias} de sequência, contando hoje. Descansar um dia também faz parte.`;
  return `${dias} de sequência até ontem. Estude hoje para manter.`;
}

/** Conquistas agrupadas por categoria, na ordem em que a API mandou. */
export function groupAchievements(list: Achievement[]): [AchievementCategory, Achievement[]][] {
  const out = new Map<AchievementCategory, Achievement[]>();
  for (const a of list) out.set(a.category, [...(out.get(a.category) ?? []), a]);
  return [...out.entries()];
}

export const formatNumber = (n: number) => n.toLocaleString('pt-BR');
