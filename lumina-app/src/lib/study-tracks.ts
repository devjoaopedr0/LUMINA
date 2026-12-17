/**
 * Trilha que o aluno escolhe no cadastro: o vestibular que quer trilhar agora.
 * Só entram as provas que a Lumina já atende, com o que cada uma tem de
 * verdade; o resto vai em "Outro", com o nome digitado (é isso que decide o
 * que entra depois: docs/VESTIBULARES_PROXIMOS.md). Mesma lista em
 * lumina-backend/src/users/study-tracks.ts.
 */
export type StudyTrack = 'ENEM' | 'FUVEST' | 'UNICAMP' | 'UNESP' | 'UERJ' | 'OUTRO';

export interface StudyTrackOption {
  value: StudyTrack;
  label: string;
  /** O que a Lumina tem hoje para essa trilha, sem prometer o que não tem. */
  support: string;
  /** Prova com questões próprias no banco (filtro do banco já vem marcado). */
  bankExam?: 'ENEM' | 'FUVEST';
  /** Ainda sem questões da prova no banco: o estudo usa a base do ENEM. */
  partial?: boolean;
}

export const STUDY_TRACKS: StudyTrackOption[] = [
  { value: 'ENEM', label: 'ENEM', support: 'Banco de questões, simulados no formato ENEM, redação com correção por competência e metas do Sisu.', bankExam: 'ENEM' },
  { value: 'FUVEST', label: 'Fuvest (USP)', support: 'Questões da Fuvest no banco, calendário das fases e revisão de véspera.', bankExam: 'FUVEST' },
  { value: 'UNICAMP', label: 'Unicamp', support: 'Calendário das fases e revisão de véspera. Questões da Unicamp no banco em breve.', partial: true },
  { value: 'UNESP', label: 'Unesp', support: 'Calendário das fases e revisão de véspera. Questões da Unesp no banco em breve.', partial: true },
  { value: 'UERJ', label: 'Uerj', support: 'Calendário do Exame Discursivo e revisão de véspera. Questões da Uerj no banco em breve.', partial: true },
  { value: 'OUTRO', label: 'Outro vestibular ou concurso', support: 'Ainda sem material próprio: você estuda com a base do ENEM e nos conta qual é, para entrar na fila.', partial: true },
];

export function studyTrackOption(value: string | null | undefined): StudyTrackOption | null {
  return STUDY_TRACKS.find((t) => t.value === value) ?? null;
}

/** Nome para mostrar: "Outro" vira o que a pessoa digitou. */
export function studyTrackLabel(value: string | null | undefined, other?: string | null): string | null {
  const option = studyTrackOption(value);
  if (!option) return null;
  return option.value === 'OUTRO' && other?.trim() ? other.trim() : option.label;
}
