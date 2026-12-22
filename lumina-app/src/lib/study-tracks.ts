/**
 * Trilhas que o aluno escolhe no cadastro: os vestibulares que quer trilhar
 * agora (pode marcar mais de um). Só entram provas que a Lumina atende; o resto
 * vai em "Outro", com o nome digitado (docs/VESTIBULARES_PROXIMOS.md). Mesma
 * lista em lumina-backend/src/users/study-tracks.ts.
 *
 * Se a prova tem questões no banco não fica escrito aqui: vem de
 * GET /public/exam-coverage. Publicou a primeira questão da Unicamp, a trilha
 * da Unicamp passa a mostrar as questões e o banco já abre filtrado nela.
 */
import type { ExamCoverage } from '@/lib/api';

export type StudyTrack = 'ENEM' | 'FUVEST' | 'UNICAMP' | 'UNESP' | 'UERJ' | 'UECE' | 'ITA' | 'IME' | 'OUTRO';

export interface StudyTrackOption {
  value: StudyTrack;
  label: string;
  /** Nome da prova no banco de questões (campo `exam` das questões). */
  examName?: string;
  /** O que a trilha tem além das questões, sem prometer o que não existe. */
  extras: string;
}

export const STUDY_TRACKS: StudyTrackOption[] = [
  { value: 'ENEM', label: 'ENEM', examName: 'ENEM', extras: 'Simulados no formato ENEM, redação com correção por competência e metas do Sisu.' },
  { value: 'FUVEST', label: 'Fuvest (USP)', examName: 'FUVEST', extras: 'Calendário das fases e revisão de véspera.' },
  { value: 'UNICAMP', label: 'Unicamp', examName: 'UNICAMP', extras: 'Calendário das fases e revisão de véspera.' },
  { value: 'UNESP', label: 'Unesp', examName: 'UNESP', extras: 'Calendário das fases e revisão de véspera.' },
  { value: 'UERJ', label: 'Uerj', examName: 'UERJ', extras: 'Calendário do Exame Discursivo e revisão de véspera.' },
  { value: 'UECE', label: 'UECE', examName: 'UECE', extras: 'Treino com as provas da 1ª fase.' },
  { value: 'ITA', label: 'ITA', examName: 'ITA', extras: 'Treino com as provas da 1ª fase.' },
  { value: 'IME', label: 'IME', examName: 'IME', extras: 'Treino com as provas da 1ª fase.' },
  { value: 'OUTRO', label: 'Outro vestibular ou concurso', extras: 'Ainda sem material próprio: você estuda com a base do ENEM e nos conta qual é, para entrar na fila.' },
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

const sameExam = (a: string, b: string) => a.trim().toLocaleUpperCase('pt-BR') === b.trim().toLocaleUpperCase('pt-BR');

/** Quantas questões publicadas a trilha tem (0 sem prova no banco ou sem dados). */
export function trackQuestionCount(track: StudyTrackOption, coverage: ExamCoverage[] | null): number {
  if (!track.examName || !coverage) return 0;
  return coverage.find((c) => sameExam(c.exam, track.examName!))?.questions ?? 0;
}

/** O texto de cada trilha: questões de verdade (ou "em breve") e o resto. Sem dados, não promete nada. */
export function studyTrackSupport(track: StudyTrackOption, coverage: ExamCoverage[] | null): string {
  if (!track.examName) return track.extras;
  if (!coverage) return track.extras;
  const n = trackQuestionCount(track, coverage);
  const name = track.label.replace(/ \(.*\)$/, '');
  const of = ['ENEM', 'ITA', 'IME'].includes(name) ? 'do' : 'da';
  if (n > 0) return `${n} ${n === 1 ? 'questão' : 'questões'} ${of} ${name} no banco. ${track.extras}`;
  return `${track.extras} Questões ${of} ${name} no banco em breve.`;
}

/** Provas das trilhas que já têm questões: é nelas que o banco abre filtrado. */
export function trackBankExams(tracks: readonly string[] | null | undefined, coverage: ExamCoverage[] | null): string[] {
  if (!coverage) return [];
  return [...new Set((tracks ?? [])
    .map((t) => studyTrackOption(t))
    .filter((t): t is StudyTrackOption => Boolean(t && trackQuestionCount(t, coverage) > 0))
    .map((t) => coverage.find((c) => sameExam(c.exam, t.examName!))!.exam))];
}
