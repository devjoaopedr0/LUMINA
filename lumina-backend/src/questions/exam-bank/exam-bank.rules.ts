/**
 * Regras do Banco Multibancas (docs/BANCO_MULTIBANCAS.md) sem banco de dados:
 * ciclo de publicação, o que falta para publicar e o histórico de mudanças.
 */
import { QuestionStatus, QuestionType } from '@prisma/client';
import { AnswerDataError, discursiveTexts, parseAnswerData } from '../question-formats';

/** Para onde cada situação pode ir. */
export const STATUS_TRANSITIONS: Record<QuestionStatus, QuestionStatus[]> = {
  DRAFT: [QuestionStatus.IN_REVIEW, QuestionStatus.ARCHIVED],
  IN_REVIEW: [QuestionStatus.PUBLISHED, QuestionStatus.REJECTED, QuestionStatus.DRAFT],
  REJECTED: [QuestionStatus.DRAFT, QuestionStatus.ARCHIVED],
  PUBLISHED: [QuestionStatus.IN_REVIEW, QuestionStatus.ARCHIVED],
  ARCHIVED: [QuestionStatus.DRAFT],
};

export const STATUS_LABEL: Record<QuestionStatus, string> = {
  DRAFT: 'Rascunho',
  IN_REVIEW: 'Em revisão',
  PUBLISHED: 'Publicada',
  REJECTED: 'Rejeitada',
  ARCHIVED: 'Arquivada',
};

export class BankRuleError extends Error {}

export function assertTransition(from: QuestionStatus, to: QuestionStatus, note?: string | null): void {
  if (from === to) throw new BankRuleError(`A questão já está como ${STATUS_LABEL[to].toLowerCase()}.`);
  if (!STATUS_TRANSITIONS[from].includes(to)) {
    throw new BankRuleError(`Não dá para passar de ${STATUS_LABEL[from].toLowerCase()} para ${STATUS_LABEL[to].toLowerCase()}.`);
  }
  if (to === QuestionStatus.REJECTED && !note?.trim()) {
    throw new BankRuleError('Explique por que a questão foi rejeitada.');
  }
}

/** O mínimo para uma questão ir ao aluno. */
export interface PublishCandidate {
  type: QuestionType;
  stem: string;
  subject: string;
  answerData: unknown;
  alternatives: { isCorrect: boolean }[];
  partLabel?: string | null;
  parts?: PublishCandidate[];
}

/**
 * Marcadores [Figura N] que a leitura do PDF deixou e ninguém trocou pela
 * imagem recortada. Questão com marcador sobrando chega ao aluno sem a figura
 * (e, na alternativa em imagem, sem a alternativa): não publica.
 */
interface FigureCandidate {
  stem: string;
  alternatives: { text?: string }[];
  answerData?: unknown;
  partLabel?: string | null;
  parts?: FigureCandidate[];
}

export function figureMarkerProblems(question: FigureCandidate): string[] {
  const marker = /\[(?:figura|imagem|gráfico|grafico)\s*(\d+)\]/i;
  const problems: string[] = [];
  const where = question.partLabel ? `Subitem ${question.partLabel}: ` : '';
  const inStem = marker.exec(question.stem);
  if (inStem) problems.push(`${where}falta recortar a figura ${inStem[1]} do enunciado.`);
  question.alternatives.forEach((a, i) => {
    const found = marker.exec(a.text ?? '');
    if (found) problems.push(`${where}falta recortar a figura ${found[1]} da alternativa ${String.fromCharCode(65 + i)}.`);
  });
  const inAnswer = marker.exec(discursiveTexts(question.answerData).join('\n'));
  if (inAnswer) problems.push(`${where}falta recortar a figura ${inAnswer[1]} da resposta esperada.`);
  for (const part of question.parts ?? []) problems.push(...figureMarkerProblems(part));
  return problems;
}

/** Problemas que impedem publicar. Lista vazia = pode publicar. */
export function publishProblems(question: PublishCandidate): string[] {
  const where = question.partLabel ? `Subitem ${question.partLabel}: ` : '';
  const problems: string[] = [];
  if (question.stem.trim().length < 5) problems.push(`${where}o enunciado está vazio.`);
  if (!question.partLabel && !question.subject.trim()) problems.push('Falta a disciplina.');
  switch (question.type) {
    case QuestionType.MULTIPLE_CHOICE: {
      if (question.alternatives.length < 2) problems.push(`${where}faltam alternativas.`);
      const correct = question.alternatives.filter((a) => a.isCorrect).length;
      if (correct !== 1) problems.push(`${where}marque exatamente uma alternativa correta.`);
      break;
    }
    case QuestionType.COMPOSITE: {
      const parts = question.parts ?? [];
      if (!parts.length) problems.push('Questão com subitens precisa de ao menos um subitem.');
      for (const part of parts) problems.push(...publishProblems(part));
      break;
    }
    default:
      try {
        if (!parseAnswerData(question.type, question.answerData)) problems.push(`${where}falta o gabarito.`);
      } catch (error) {
        if (!(error instanceof AnswerDataError)) throw error;
        problems.push(`${where}${error.message}`);
      }
  }
  return problems;
}

/** Campos acompanhados no histórico. */
export const TRACKED_FIELDS = [
  'type',
  'subject',
  'topic',
  'difficulty',
  'exam',
  'examId',
  'year',
  'examNumber',
  'stem',
  'explanation',
  'sourceType',
  'sourceName',
  'sourceUrl',
  'license',
  'answerStatus',
] as const;

type Tracked = Partial<Record<(typeof TRACKED_FIELDS)[number], unknown>>;

/** { campo: { from, to } } só com o que mudou. Textos longos ficam resumidos. */
export function diffFields(before: Tracked, after: Tracked): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const field of TRACKED_FIELDS) {
    if (!(field in after)) continue;
    const from = before[field] ?? null;
    const to = after[field] ?? null;
    if (from !== to) changes[field] = { from: clip(from), to: clip(to) };
  }
  return changes;
}

const clip = (value: unknown) => (typeof value === 'string' && value.length > 300 ? `${value.slice(0, 300)}…` : value);

/** Assinatura do gabarito, para saber se ele mudou numa edição. */
export function answerSignature(question: { answerData: unknown; alternatives: { text: string; isCorrect: boolean }[] }): string {
  return JSON.stringify({ data: question.answerData ?? null, alternatives: question.alternatives.map((a) => [a.text.trim(), a.isCorrect]) });
}

/** Gabarito oficial: "A".."F" ou 1..6 → posição; "X", "*" ou "ANULADA" → nula. */
export function parseOfficialAnswer(value: unknown): number | 'ANNULLED' | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6) return value;
  if (typeof value !== 'string') return null;
  const v = value.trim().toUpperCase();
  if (['X', '*', 'ANULADA', 'NULA'].includes(v)) return 'ANNULLED';
  if (/^[A-F]$/.test(v)) return v.charCodeAt(0) - 64;
  if (/^[1-6]$/.test(v)) return Number(v);
  return null;
}

/** Identificador do caderno dentro do ano (único por edição): "1ª fase · Azul · Inglês". */
export function paperEditionKey(parts: (string | null | undefined)[]): string {
  return parts.filter((p): p is string => !!p && !!p.trim()).map((p) => p.trim()).join(' · ').slice(0, 40);
}
