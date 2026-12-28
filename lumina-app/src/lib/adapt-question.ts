/** Adaptação de questões pelo professor (docs/ADAPTAR_QUESTOES.md). */
export type AdaptationGoal = 'EASIER' | 'HARDER' | 'SIMPLE_LANGUAGE' | 'READING_SUPPORT';

export const ADAPTATION_GOALS: { value: AdaptationGoal; label: string; description: string }[] = [
  { value: 'EASIER', label: 'Mais fácil', description: 'Menos etapas e dados mais simples, na mesma habilidade.' },
  { value: 'HARDER', label: 'Mais difícil', description: 'Uma etapa a mais de raciocínio, para quem já domina.' },
  { value: 'SIMPLE_LANGUAGE', label: 'Linguagem mais simples', description: 'Palavras comuns e frases diretas. O conteúdo cobrado não muda.' },
  { value: 'READING_SUPPORT', label: 'Leitura mais leve', description: 'Uma ideia por frase e dados em lista. Ajuda quem tem dislexia, TDAH ou dificuldade de leitura.' },
];

export const NOTE_MAX = 300;

export interface AdaptedAlternative {
  text: string;
  isCorrect: boolean;
  explanation?: string;
}

export interface AdaptedDraft {
  stem: string;
  explanation: string;
  difficulty: 'FACIL' | 'MEDIA' | 'DIFICIL';
  alternatives: AdaptedAlternative[];
}

export interface AdaptationPreview {
  goal: AdaptationGoal;
  original: { id: string; stem: string; explanation: string | null; difficulty: AdaptedDraft['difficulty']; exam: string; year: number | null; alternatives: { text: string; isCorrect: boolean }[] };
  adapted: AdaptedDraft & { changes: string };
  hasImage: boolean;
  check: { status: 'OK' | 'WARNING' | 'SKIPPED'; note: string | null };
}

/** Mesma regra da API: criar conteúdo é do professor; a gestão só acompanha. */
export const canAdaptQuestions = (accountType: string | null | undefined): boolean => accountType === 'TEACHER' || accountType === 'ADMIN';

/** Por que a versão ainda não pode ser salva, ou null. */
export function draftProblem(draft: AdaptedDraft): string | null {
  if (draft.stem.trim().length < 12) return 'Escreva o enunciado.';
  const texts = draft.alternatives.map((a) => a.text.trim().toLocaleLowerCase('pt-BR'));
  if (texts.some((t) => !t)) return 'Preencha todas as alternativas.';
  if (new Set(texts).size !== texts.length) return 'Há alternativas repetidas.';
  if (draft.alternatives.filter((a) => a.isCorrect).length !== 1) return 'Marque a alternativa correta.';
  return null;
}
