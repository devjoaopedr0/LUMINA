/**
 * Área administrativa do Banco Multibancas (docs/BANCO_MULTIBANCAS.md):
 * tipos das respostas e utilitários puros, testados em
 * test/banco-multibancas.check.ts.
 */
import type { QuestionAnswerStatus, QuestionStatus, QuestionType } from '@/lib/question-formats';

export interface BankEditionSummary {
  id: string;
  name: string;
  year: number | null;
  publishedQuestions: number;
}

export interface BankSeries {
  id: string;
  slug: string;
  name: string;
  examName: string;
  description: string | null;
  editions: BankEditionSummary[];
}

export interface BankBoard {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  website: string | null;
  notes: string | null;
  series: BankSeries[];
}

export interface BankSummary {
  workspaceId: string;
  byStatus: Partial<Record<QuestionStatus, number>>;
  byType: Partial<Record<QuestionType, number>>;
  byAnswerStatus: Partial<Record<QuestionAnswerStatus, number>>;
  bySourceType: Record<string, number>;
}

export interface BankPaper {
  id: string;
  year: number;
  edition: string;
  phaseId: string | null;
  bookletName: string | null;
  bookletColor: string | null;
  language: string | null;
  pdfUrl: string | null;
  status: string;
  hasAnswerKey: boolean;
  questionCount: number;
}

export interface BankEdition {
  id: string;
  name: string;
  year: number | null;
  series: { id: string; name: string; board: { id: string; shortName: string } } | null;
  questionCount: number;
  statusCounts: Partial<Record<QuestionStatus, number>>;
  applications: { id: string; name: string; position: number; phases: { id: string; name: string; position: number; date: string | null }[] }[];
  papers: BankPaper[];
}

export interface AnswerKeyReport {
  saved: number;
  confirmed: number[];
  /** Questões lidas do PDF que estavam sem resposta e receberam a do gabarito oficial. */
  filled?: number[];
  disputed: number[];
  annulled: number[];
  withoutQuestion: number[];
}

export interface BankRevision {
  id: string;
  action: 'CREATED' | 'UPDATED' | 'STATUS_CHANGED' | 'ANSWER_CHANGED' | 'MERGED' | 'IMPORTED';
  changes: Record<string, { from: unknown; to: unknown }> | null;
  note: string | null;
  createdAt: string;
  author: { id: string; name: string } | null;
}

export interface DuplicateGroup {
  reason: 'CONTENT' | 'NUMBER';
  questions: {
    id: string;
    stem: string;
    exam: string;
    year: number | null;
    examNumber: number | null;
    status: QuestionStatus;
    type: QuestionType;
    sourceType: string;
    createdAt: string;
    _count: { attempts: number };
  }[];
}

export interface BankAlternativePayload {
  text: string;
  isCorrect: boolean;
  explanation?: string;
}

export interface BankPartPayload {
  partLabel: string;
  type: Exclude<QuestionType, 'COMPOSITE'>;
  stem: string;
  alternatives?: BankAlternativePayload[];
  answerData?: Record<string, unknown>;
  explanation?: string;
}

export interface BankQuestionPayload {
  type: QuestionType;
  subjectId?: string;
  subject?: string;
  topicId?: string;
  topic?: string;
  difficulty: 'FACIL' | 'MEDIA' | 'DIFICIL';
  examId?: string;
  paperId?: string;
  examNumber?: number;
  pageNumber?: number;
  stem: string;
  explanation?: string;
  sourceType?: 'OFFICIAL' | 'AUTHORED' | 'LICENSED' | 'CONTRIBUTION';
  sourceName?: string;
  sourceUrl?: string;
  license?: string;
  answerStatus?: QuestionAnswerStatus;
  alternatives?: BankAlternativePayload[];
  answerData?: Record<string, unknown>;
  parts?: BankPartPayload[];
}

export interface BankCreatePayloads {
  boards: { slug: string; name: string; shortName: string; website?: string; notes?: string };
  series: { boardId: string; slug: string; name: string; examName: string; description?: string };
  editions: { seriesId: string; year: number; name?: string; description?: string };
  applications: { examId: string; name: string; position?: number };
  phases: { applicationId: string; name: string; position?: number; date?: string };
  papers: { examId: string; phaseId?: string; bookletName?: string; bookletColor?: string; language?: string; pdfUrl?: string };
}

export const ORIGIN_OPTIONS = [
  { value: 'OFFICIAL', label: 'Oficial (prova de banca)' },
  { value: 'AUTHORED', label: 'Autoral da Lumina' },
  { value: 'LICENSED', label: 'Licenciada' },
  { value: 'CONTRIBUTION', label: 'Contribuição (não verificada)' },
] as const;

export const REVISION_LABEL: Record<BankRevision['action'], string> = {
  CREATED: 'Criada',
  UPDATED: 'Editada',
  STATUS_CHANGED: 'Situação alterada',
  ANSWER_CHANGED: 'Gabarito alterado',
  MERGED: 'Duplicata mesclada',
  IMPORTED: 'Importada',
};

export const FIELD_LABEL: Record<string, string> = {
  type: 'Formato',
  subject: 'Disciplina',
  topic: 'Assunto',
  difficulty: 'Dificuldade',
  exam: 'Exame',
  examId: 'Edição',
  year: 'Ano',
  examNumber: 'Número',
  stem: 'Enunciado',
  explanation: 'Comentário',
  sourceType: 'Origem',
  sourceName: 'Fonte',
  sourceUrl: 'Documento de origem',
  license: 'Licença',
  answerStatus: 'Situação do gabarito',
  status: 'Situação',
  answer: 'Gabarito',
  duplicateOf: 'Duplicata de',
  absorbed: 'Absorveu',
};

/** "campo: antes → depois" para o histórico. */
export function describeChanges(changes: BankRevision['changes']): string[] {
  if (!changes) return [];
  const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v).length > 60 ? `${String(v).slice(0, 60)}…` : String(v));
  return Object.entries(changes).map(([field, { from, to }]) => `${FIELD_LABEL[field] ?? field}: ${show(from)} → ${show(to)}`);
}

/**
 * Gabarito colado como texto: "1 C", "2-A", "3: X" ou "CAEBD…" (sequência a
 * partir da questão 1). Devolve número → resposta e as linhas que não deu
 * para ler.
 */
export function parseAnswerKeyText(text: string, start = 1): { answers: Record<string, string>; invalid: string[] } {
  const answers: Record<string, string> = {};
  const invalid: string[] = [];
  const compact = text.replace(/\s+/g, '');
  if (/^[A-Fa-fXx*]+$/.test(compact) && compact.length > 1 && !/\d/.test(text)) {
    [...compact.toUpperCase()].forEach((letter, i) => (answers[String(start + i)] = letter));
    return { answers, invalid };
  }
  for (const raw of text.split(/[\n;,]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^(\d{1,4})\s*[-:.)=]?\s*([A-Fa-f]|[1-6]|[Xx*]|anulada)$/i.exec(line);
    if (!m) {
      invalid.push(line);
      continue;
    }
    answers[String(Number(m[1]))] = m[2].toUpperCase();
  }
  return { answers, invalid };
}

/** Arquivo → base64 sem o prefixo "data:". */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;]+;base64,/, ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Texto curto do caderno: "1ª fase · Prova V · Azul · Inglês". */
export function paperLabel(paper: Pick<BankPaper, 'edition' | 'bookletName' | 'bookletColor' | 'language'>, phaseName?: string | null): string {
  return [phaseName, paper.bookletName, paper.bookletColor, paper.language].filter(Boolean).join(' · ') || paper.edition || 'Caderno único';
}

/** Lista de questões em JSON colada pela equipe: aceita uma lista ou { questions: [...] }. */
export function parseImportJson(text: string): { ok: true; questions: BankQuestionPayload[] } | { ok: false; message: string } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: 'O texto não é um JSON válido.' };
  }
  const list = Array.isArray(data) ? data : (data as { questions?: unknown })?.questions;
  if (!Array.isArray(list) || !list.length) return { ok: false, message: 'Envie uma lista de questões (ou { "questions": [...] }).' };
  if (list.length > 200) return { ok: false, message: 'Envie até 200 questões por vez.' };
  const bad = list.findIndex((q) => !q || typeof q !== 'object' || typeof (q as BankQuestionPayload).type !== 'string' || typeof (q as BankQuestionPayload).stem !== 'string');
  if (bad >= 0) return { ok: false, message: `A questão ${bad + 1} precisa de "type" e "stem".` };
  return { ok: true, questions: list as BankQuestionPayload[] };
}

// ---------------------------------------------------------------------------
// Formulário do editor → payload da API
// ---------------------------------------------------------------------------

export interface AlternativeForm {
  text: string;
  isCorrect: boolean;
  explanation: string;
}

export interface PartForm {
  partLabel: string;
  type: Exclude<QuestionType, 'COMPOSITE'>;
  stem: string;
  explanation: string;
  alternatives: AlternativeForm[];
  answer: import('@/lib/question-formats').AnswerEditor;
}

export interface BankQuestionForm {
  type: QuestionType;
  subject: string;
  topic: string;
  difficulty: 'FACIL' | 'MEDIA' | 'DIFICIL';
  examId: string;
  paperId: string;
  examNumber: string;
  pageNumber: string;
  stem: string;
  explanation: string;
  sourceType: 'OFFICIAL' | 'AUTHORED' | 'LICENSED' | 'CONTRIBUTION';
  sourceName: string;
  sourceUrl: string;
  license: string;
  answerStatus: QuestionAnswerStatus;
  alternatives: AlternativeForm[];
  answer: import('@/lib/question-formats').AnswerEditor;
  parts: PartForm[];
}

export const emptyAlternatives = (): AlternativeForm[] =>
  Array.from({ length: 5 }, (_, i) => ({ text: '', isCorrect: i === 0, explanation: '' }));

const optionalInt = (value: string) => (value.trim() && Number.isInteger(Number(value)) ? Number(value) : undefined);
const optionalText = (value: string) => value.trim() || undefined;

function alternativesPayload(list: AlternativeForm[]): BankAlternativePayload[] {
  return list
    .filter((a) => a.text.trim())
    .map((a) => ({ text: a.text.trim(), isCorrect: a.isCorrect, ...(a.explanation.trim() ? { explanation: a.explanation.trim() } : {}) }));
}

/** Formulário → corpo de POST/PATCH /exam-bank/questions. Só manda o que o formato usa. */
export function bankPayloadFrom(form: BankQuestionForm, answerDataFrom: (type: QuestionType, editor: BankQuestionForm['answer']) => Record<string, unknown> | undefined): BankQuestionPayload {
  const payload: BankQuestionPayload = {
    type: form.type,
    subject: form.subject.trim(),
    topic: optionalText(form.topic),
    difficulty: form.difficulty,
    examId: optionalText(form.examId),
    paperId: optionalText(form.paperId),
    examNumber: optionalInt(form.examNumber),
    pageNumber: optionalInt(form.pageNumber),
    stem: form.stem.trim(),
    explanation: optionalText(form.explanation),
    sourceType: form.sourceType,
    sourceName: optionalText(form.sourceName),
    sourceUrl: optionalText(form.sourceUrl),
    license: optionalText(form.license),
    answerStatus: form.answerStatus,
  };
  if (form.type === 'MULTIPLE_CHOICE') payload.alternatives = alternativesPayload(form.alternatives);
  else if (form.type === 'COMPOSITE') {
    payload.parts = form.parts.map((part) => ({
      partLabel: part.partLabel.trim().toLowerCase(),
      type: part.type,
      stem: part.stem.trim(),
      ...(part.explanation.trim() ? { explanation: part.explanation.trim() } : {}),
      ...(part.type === 'MULTIPLE_CHOICE' ? { alternatives: alternativesPayload(part.alternatives) } : { answerData: answerDataFrom(part.type, part.answer) }),
    }));
  } else payload.answerData = answerDataFrom(form.type, form.answer);
  // Remove chaves vazias para o PATCH não apagar o que não foi tocado por engano.
  return Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined)) as unknown as BankQuestionPayload;
}

/** Próximo rótulo de subitem: a, b, c… */
export const nextPartLabel = (parts: { partLabel: string }[]) => String.fromCharCode(97 + Math.min(parts.length, 25));
