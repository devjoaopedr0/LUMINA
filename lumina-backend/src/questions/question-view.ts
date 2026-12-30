/**
 * Como uma questão do Banco Multibancas aparece para o aluno
 * (docs/BANCO_MULTIBANCAS.md): o que ele precisa para responder, sem o
 * gabarito, e de onde a questão veio. Funções puras, sem banco.
 */
import { Prisma, QuestionSourceType, QuestionType } from '@prisma/client';
import { AnswerData, parseAnswerData, AnswerDataError, QUESTION_TYPE_LABEL } from './question-formats';
import type { QuestionProvenanceRelations } from './questions.repository';

/** O que o aluno vê para responder cada formato. Nunca leva o gabarito. */
export interface QuestionFormatView {
  statements?: { label: string; text: string }[];
  propositions?: { value: number; text: string }[];
  unit?: string | null;
  theme?: string;
  instructions?: string | null;
}

/** answer_data salvo, validado; nulo quando ausente ou corrompido. */
export function safeAnswerData(type: QuestionType, raw: Prisma.JsonValue | null | undefined): AnswerData | null {
  if (raw === null || raw === undefined) return null;
  try {
    return parseAnswerData(type, raw);
  } catch (error) {
    if (error instanceof AnswerDataError) return null;
    throw error;
  }
}

export function formatView(type: QuestionType, raw: Prisma.JsonValue | null | undefined): QuestionFormatView | null {
  const answer = safeAnswerData(type, raw);
  if (!answer) return null;
  switch (answer.kind) {
    case 'TRUE_FALSE':
      return { statements: answer.statements.map(({ label, text }) => ({ label, text })) };
    case 'SUMMATION':
      return { propositions: answer.propositions.map(({ value, text }) => ({ value, text })) };
    case 'NUMERIC':
      return { unit: answer.unit ?? null };
    case 'ESSAY':
      return { theme: answer.theme, instructions: answer.instructions ?? null };
    default:
      return {};
  }
}

/** Natureza da questão, separando o que é oficial do que não é. */
export type QuestionOriginKind = 'OFFICIAL' | 'AUTHORED' | 'LICENSED' | 'CONTRIBUTION' | 'GENERATED' | 'IMPORTED';

export const ORIGIN_LABEL: Record<QuestionOriginKind, string> = {
  OFFICIAL: 'Questão oficial',
  AUTHORED: 'Autoral da Lumina',
  LICENSED: 'Licenciada',
  CONTRIBUTION: 'Contribuição não verificada',
  GENERATED: 'Gerada pela LuminIA',
  IMPORTED: 'Importada, aguardando verificação',
};

export function originKind(sourceType: QuestionSourceType): QuestionOriginKind {
  switch (sourceType) {
    case QuestionSourceType.OFFICIAL:
    case QuestionSourceType.AUTHORED:
    case QuestionSourceType.LICENSED:
    case QuestionSourceType.CONTRIBUTION:
    case QuestionSourceType.GENERATED:
    case QuestionSourceType.IMPORTED:
      return sourceType;
    case QuestionSourceType.PARTNER:
    default:
      return 'AUTHORED';
  }
}

export interface QuestionProvenanceView {
  origin: QuestionOriginKind;
  originLabel: string;
  board: { id: string; name: string; shortName: string } | null;
  series: { id: string; name: string } | null;
  edition: { id: string; name: string; year: number | null } | null;
  application: string | null;
  phase: string | null;
  paperId: string | null;
  booklet: string | null;
  language: string | null;
  originalNumber: number | null;
  page: number | null;
  sourceUrl: string | null;
  license: string | null;
  /** Origem declarada por um aluno (captura ou contribuição): nunca verificada. */
  declared: string | null;
  /** Questão gerada pela LuminIA: exame de referência de estilo ("estilo FUVEST"). Nunca é a prova. */
  style: string | null;
}

/** Versão de outra questão, feita com a LuminIA e conferida pelo professor (docs/ADAPTAR_QUESTOES.md). */
const isAdapted = (metadata: unknown): boolean => Boolean((metadata as { adaptation?: unknown } | null)?.adaptation);

/** Exame que serviu de estilo para a questão gerada pela LuminIA. */
function styleOf(metadata: unknown): string | null {
  const name = (metadata as { generated?: { styleOf?: { name?: unknown } } } | null)?.generated?.styleOf?.name;
  return typeof name === 'string' && name.trim() ? `estilo ${name.trim()}`.slice(0, 80) : null;
}

/** A origem que o aluno declarou, guardada nos metadados da questão. */
function declaredSource(metadata: unknown): string | null {
  const meta = metadata as { capture?: { description?: unknown }; contribution?: { description?: unknown } } | null;
  const text = meta?.contribution?.description ?? meta?.capture?.description;
  return typeof text === 'string' && text.trim() ? text.trim().slice(0, 300) : null;
}

export function provenanceView(
  question: QuestionProvenanceRelations & {
    sourceType: QuestionSourceType;
    examNumber: number | null;
    sourceUrl?: string | null;
    license?: string | null;
    metadata?: unknown;
  },
): QuestionProvenanceView {
  const origin = originKind(question.sourceType);
  const series = question.examRef?.series ?? null;
  const link = question.examPaperQuestions?.[0] ?? null;
  const paper = link?.paper ?? null;
  const booklet = [paper?.bookletName, paper?.bookletColor].filter(Boolean).join(' · ') || null;
  return {
    origin,
    originLabel: isAdapted(question.metadata) ? 'Adaptada pelo professor' : ORIGIN_LABEL[origin],
    board: series?.board ?? null,
    series: series ? { id: series.id, name: series.name } : null,
    edition: question.examRef ? { id: question.examRef.id, name: question.examRef.name, year: question.examRef.year } : null,
    application: paper?.phase?.application.name ?? null,
    phase: paper?.phase?.name ?? null,
    paperId: paper?.id ?? null,
    booklet,
    language: paper?.language ?? null,
    originalNumber: link?.number ?? question.examNumber ?? null,
    page: link?.pageNumber ?? null,
    sourceUrl: question.sourceUrl ?? null,
    license: question.license ?? null,
    declared: declaredSource(question.metadata),
    style: styleOf(question.metadata),
  };
}

export const typeLabel = (type: QuestionType) => QUESTION_TYPE_LABEL[type];
