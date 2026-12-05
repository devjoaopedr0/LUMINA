/**
 * Modo revisão de véspera (item 35). Regras puras: escolhe, do que o aluno já
 * tem na Lumina, um material curto para a véspera da prova. Nada de conteúdo
 * novo: rever o que já foi estudado, descansar e chegar bem.
 * Sem dependências de runtime do app: testado direto no Node (test/vespera.check.ts).
 */

export type EveExam = 'ENEM_DIA_1' | 'ENEM_DIA_2' | 'OUTRA';

export const EVE_EXAMS: Record<EveExam, { label: string; description: string }> = {
  ENEM_DIA_1: { label: 'ENEM, 1º dia', description: 'Linguagens, Ciências Humanas e Redação' },
  ENEM_DIA_2: { label: 'ENEM, 2º dia', description: 'Ciências da Natureza e Matemática' },
  OUTRA: { label: 'Outra prova', description: 'Vestibular, prova da escola ou concurso' },
};

const DAY_1 = ['língua portuguesa', 'portugues', 'português', 'literatura', 'redação', 'redacao', 'inglês', 'ingles', 'espanhol', 'artes', 'educação física', 'história', 'historia', 'geografia', 'filosofia', 'sociologia', 'linguagens', 'humanas'];
const DAY_2 = ['matemática', 'matematica', 'física', 'fisica', 'química', 'quimica', 'biologia', 'natureza'];

function norm(text: string): string {
  return text.trim().toLowerCase();
}

/** A matéria cai nessa prova? Em "Outra prova", tudo vale. */
export function subjectInExam(subject: string, exam: EveExam): boolean {
  if (exam === 'OUTRA') return true;
  const s = norm(subject);
  const list = exam === 'ENEM_DIA_1' ? DAY_1 : DAY_2;
  return list.some((name) => s.includes(name));
}

/** Fórmulas só fazem sentido no 2º dia (ou em outra prova). */
export const showsFormulas = (exam: EveExam) => exam !== 'ENEM_DIA_1';
/** Repertórios são para a redação, no 1º dia (ou em outra prova). */
export const showsRepertoires = (exam: EveExam) => exam !== 'ENEM_DIA_2';

export interface MasteryLike {
  topicId: string;
  topic: string;
  subject: string;
  masteryScore: number;
  attempts: number;
  status: string;
}

/** Até 5 assuntos já estudados que pedem atenção, do mais fraco ao menos fraco. */
export function attentionTopics<T extends MasteryLike>(rows: T[], exam: EveExam, max = 5): T[] {
  return rows
    .filter((r) => r.attempts > 0 && r.status !== 'DOMINADO' && r.status !== 'NAO_ESTUDADO' && subjectInExam(r.subject, exam))
    .sort((a, b) => a.masteryScore - b.masteryScore || b.attempts - a.attempts)
    .slice(0, max);
}

export interface ErrorLike {
  questionId: string;
  subject: string;
  status: string;
  wrongAttempts: number;
  lastWrongAt: string;
}

/** Até 8 erros em aberto: os que se repetem primeiro, depois os mais recentes. */
export function errorsToReview<T extends ErrorLike>(rows: T[], exam: EveExam, max = 8): T[] {
  return rows
    .filter((r) => r.status === 'ABERTA' && subjectInExam(r.subject, exam))
    .sort((a, b) => b.wrongAttempts - a.wrongAttempts || b.lastWrongAt.localeCompare(a.lastWrongAt))
    .slice(0, max);
}

export interface FormulaLike {
  id: string;
  isFavorite: boolean;
  isMemorized: boolean;
  updatedAt: string;
}

/** Até 10 fórmulas: favoritas ainda não decoradas, depois favoritas, depois as não decoradas. */
export function formulasToReview<T extends FormulaLike>(rows: T[], max = 10): T[] {
  const rank = (f: T) => (f.isFavorite && !f.isMemorized ? 0 : f.isFavorite ? 1 : !f.isMemorized ? 2 : 3);
  return [...rows].sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, max);
}

export interface RepertoireLike {
  id: string;
  isFavorite?: boolean;
  updatedAt: string;
}

/** Até 6 repertórios, favoritos primeiro. */
export function repertoiresToReview<T extends RepertoireLike>(rows: T[], max = 6): T[] {
  return [...rows].sort((a, b) => Number(!!b.isFavorite) - Number(!!a.isFavorite) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, max);
}

export interface EveStep {
  title: string;
  minutes: number;
  detail: string;
}

/** Roteiro leve: no máximo cerca de 1h30 de revisão. Partes sem material ficam de fora. */
export function evePlan(exam: EveExam, counts: { errors: number; formulas: number; repertoires: number; flashcardsDue: number }): EveStep[] {
  const steps: EveStep[] = [];
  if (counts.errors) steps.push({ title: 'Rever seus erros', minutes: 25, detail: 'Leia cada questão e lembre por que errou. Não refaça listas inteiras.' });
  if (showsFormulas(exam) && counts.formulas) steps.push({ title: 'Passar as fórmulas', minutes: 20, detail: 'Leia em voz alta e lembre quando usar cada uma.' });
  if (showsRepertoires(exam) && counts.repertoires) steps.push({ title: 'Relembrar repertórios', minutes: 15, detail: 'Pense em um tema em que cada um caberia.' });
  if (counts.flashcardsDue) steps.push({ title: 'Flashcards do dia', minutes: Math.min(15, Math.max(5, Math.ceil(counts.flashcardsDue / 2))), detail: 'Só os que vencem hoje.' });
  steps.push({ title: 'Parar e descansar', minutes: 0, detail: 'Separe os documentos, durma cedo e confie no que você já estudou.' });
  return steps;
}

export const EVE_CHECKLIST = [
  'Documento oficial com foto (original)',
  'Cartão de confirmação ou local de prova conferido',
  'Caneta esferográfica preta de tubo transparente',
  'Trajeto e horário de saída planejados (portões fecham no horário)',
  'Água e lanche leve separados',
  'Despertador ajustado',
  'Dormir cedo: nada de virar a noite estudando',
] as const;

/** Chave do checklist no navegador: zera a cada dia. */
export function checklistKey(dayKey: string): string {
  return `lumina:vespera:${dayKey}`;
}
