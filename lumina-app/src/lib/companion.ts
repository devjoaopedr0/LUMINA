import type { StudyArea, TopicMasteryEntry } from './api';
import type { CompanionKind } from './preferences';

/**
 * Personagem da Minha LUMINA: a luz dele vem do mapa de domínio, não de tempo
 * de tela nem de XP. Assunto dominado vale 2 pontos de luz e assunto em
 * prática, 1. Se um assunto pede reforço, a luz dele sai até voltar.
 */
export const COMPANION_INFO: Record<CompanionKind, { label: string; defaultName: string; description: string }> = {
  VAGALUME: { label: 'Vaga-lume', defaultName: 'Lume', description: 'Curioso, acende onde você estuda' },
  COMETA: { label: 'Cometa', defaultName: 'Rastro', description: 'Não para quando pega o ritmo' },
  LUA: { label: 'Lua', defaultName: 'Nina', description: 'Tranquila, cresce uma fase por vez' },
  FAROL: { label: 'Farol', defaultName: 'Guia', description: 'Firme, mostra o caminho' },
};

export const COMPANION_AREAS: { area: StudyArea; label: string; color: string }[] = [
  { area: 'LINGUAGENS', label: 'Linguagens', color: '#f472b6' },
  { area: 'HUMANAS', label: 'Humanas', color: '#fb923c' },
  { area: 'NATUREZA', label: 'Natureza', color: '#34d399' },
  { area: 'MATEMATICA', label: 'Matemática', color: '#60a5fa' },
];

/** Matérias do banco de questões → área do ENEM (a API usa a mesma divisão). */
const SUBJECT_AREA: Record<string, StudyArea> = {
  'lingua portuguesa': 'LINGUAGENS', portugues: 'LINGUAGENS', literatura: 'LINGUAGENS', artes: 'LINGUAGENS', ingles: 'LINGUAGENS', espanhol: 'LINGUAGENS', 'educacao fisica': 'LINGUAGENS',
  matematica: 'MATEMATICA',
  fisica: 'NATUREZA', quimica: 'NATUREZA', biologia: 'NATUREZA',
  historia: 'HUMANAS', geografia: 'HUMANAS', filosofia: 'HUMANAS', sociologia: 'HUMANAS',
};

export function subjectArea(subject: string): StudyArea | null {
  return SUBJECT_AREA[subject.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()] ?? null;
}

export type Level = 0 | 1 | 2 | 3 | 4;
/** Pontos para cada nível de luz de uma área. */
const AREA_STEPS = [1, 4, 10, 20];
/** Pontos somados para cada fase do personagem. */
const STAGE_STEPS = [2, 10, 30, 70];
export const STAGE_LABEL: Record<Level, string> = { 0: 'Faísca', 1: 'Centelha', 2: 'Chama', 3: 'Clarão', 4: 'Constelação' };

const levelOf = (points: number, steps: number[]): Level => steps.filter((step) => points >= step).length as Level;

export interface CompanionLight {
  stage: Level;
  points: number;
  /** Pontos que faltam para a próxima fase; null na última. */
  missing: number | null;
  /** De 0 a 100, dentro da fase atual. */
  progress: number;
  areas: Record<StudyArea, { points: number; level: Level }>;
}

export function companionLight(entries: Pick<TopicMasteryEntry, 'subject' | 'status'>[]): CompanionLight {
  const points: Record<StudyArea, number> = { LINGUAGENS: 0, HUMANAS: 0, NATUREZA: 0, MATEMATICA: 0 };
  for (const entry of entries) {
    const area = subjectArea(entry.subject);
    if (!area) continue;
    points[area] += entry.status === 'DOMINADO' ? 2 : entry.status === 'PRATICANDO' ? 1 : 0;
  }
  const total = Object.values(points).reduce((sum, value) => sum + value, 0);
  const stage = levelOf(total, STAGE_STEPS);
  const from = stage === 0 ? 0 : STAGE_STEPS[stage - 1];
  const next = stage === 4 ? null : STAGE_STEPS[stage];
  return {
    stage,
    points: total,
    missing: next === null ? null : next - total,
    progress: next === null ? 100 : Math.round(((total - from) / (next - from)) * 100),
    areas: Object.fromEntries(Object.entries(points).map(([area, value]) => [area, { points: value, level: levelOf(value, AREA_STEPS) }])) as CompanionLight['areas'],
  };
}
