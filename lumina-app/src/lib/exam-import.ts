/**
 * Importação de provas em PDF (docs/IMPORTACAO_PROVAS.md): tipos da API e
 * regras puras da tela. A leitura do PDF no navegador fica em pdf-pages.ts.
 */
import type { QuestionStatus, QuestionType } from './question-formats.ts';
import type { Quad } from './doc-scanner.ts';

export type PageReadStatus = 'PENDING' | 'READING' | 'DONE' | 'FAILED';

export interface FigureBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImportFigure {
  index: number;
  pageNumber: number;
  box: FigureBox | null;
  description: string;
  required: boolean;
  kind: string;
  assetId?: string;
  done: boolean;
  /** Letra da alternativa que é esta imagem; null na figura do enunciado. */
  alternative?: string | null;
}

/** Onde entra uma figura que a leitura não marcou: o enunciado ou uma alternativa. */
export type FigureTarget = 'STEM' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

/** Próximo N livre para uma figura nova da questão (o servidor aceita até 20). */
export function nextFigureIndex(figures: Pick<ImportFigure, 'index'>[]): number | null {
  const next = figures.reduce((max, f) => Math.max(max, f.index), 0) + 1;
  return next <= 20 ? next : null;
}

/**
 * Põe a imagem num parágrafo próprio onde está o cursor do enunciado. Sem
 * foco no campo (cursor nunca posto), vai para o fim.
 */
export function insertAtCursor(stem: string, markdown: string, field: Pick<HTMLTextAreaElement, 'selectionStart' | 'selectionEnd'> | null): string {
  const touched = field && typeof field.selectionStart === 'number' && !(field.selectionStart === 0 && field.selectionEnd === 0 && stem.length > 0);
  const at = touched ? Math.min(field.selectionEnd ?? stem.length, stem.length) : stem.length;
  const before = stem.slice(0, at).replace(/[ \t]+$/, '');
  const after = stem.slice(at).replace(/^[ \t]+/, '');
  const lead = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const tail = !after ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
  return `${before}${lead}${markdown}${tail}${after}`;
}

/** Texto do botão de recorte: alternativa em imagem diz a letra. */
export function figureLabel(figure: Pick<ImportFigure, 'index' | 'alternative'>): string {
  return figure.alternative ? `Recortar alternativa ${figure.alternative}` : `Recortar figura ${figure.index}`;
}

export interface ImportPage {
  pageNumber: number;
  readStatus: PageReadStatus;
  readError: string | null;
  readAt: string | null;
  dimensions: { width: number; height: number } | null;
  questionNumbers: number[];
  skipped: string[];
  notes: string | null;
  /** Parte do texto do PDF que não entrou em nenhuma questão: conferir a leitura. */
  coverageWarning?: string | null;
}

export interface ImportQuestion {
  number: number;
  pageNumber: number;
  questionId: string;
  status: QuestionStatus;
  type: QuestionType;
  answerStatus: string;
  hasAnswer: boolean;
  subject: string;
  topic: string;
  excerpt: string;
  imported: boolean;
  confidence: number | null;
  needsReview: boolean;
  warnings: string[];
  figures: ImportFigure[];
}

export interface ImportStatus {
  paper: {
    id: string;
    examId: string;
    examName: string;
    year: number;
    edition: string;
    bookletName: string | null;
    bookletColor: string | null;
    language: string | null;
    status: string;
    pdfUrl: string | null;
    totalPages: number | null;
    fileName: string | null;
    answerKey: Record<string, number | null> | null;
  };
  pages: ImportPage[];
  questions: ImportQuestion[];
}

export interface PageReadResult {
  pageNumber: number;
  readStatus: PageReadStatus;
  error?: string;
  created: number[];
  replaced: number[];
  kept: number[];
  failed: { number: number; message: string }[];
  skipped: string[];
  notes: string | null;
}

export const PAGE_STATUS_LABEL: Record<PageReadStatus, string> = {
  PENDING: 'Aguardando leitura',
  READING: 'Lendo…',
  DONE: 'Lida',
  FAILED: 'Falhou',
};

/** Páginas ainda por ler, na ordem (as lidas e as que estão sendo lidas ficam de fora). */
export function pagesToRead(pages: Pick<ImportPage, 'pageNumber' | 'readStatus'>[]): number[] {
  return pages.filter((p) => p.readStatus === 'PENDING' || p.readStatus === 'FAILED').map((p) => p.pageNumber).sort((a, b) => a - b);
}

/** Páginas do PDF que ainda não foram enviadas. */
export function pagesToUpload(total: number, pages: Pick<ImportPage, 'pageNumber'>[]): number[] {
  const sent = new Set(pages.map((p) => p.pageNumber));
  return Array.from({ length: total }, (_, i) => i + 1).filter((n) => !sent.has(n));
}

/**
 * Caixa sugerida pela leitura → cantos para o recorte, com uma folga em
 * volta (a caixa da IA costuma cortar legendas e rótulos).
 */
export function boxToQuad(box: FigureBox, width: number, height: number, pad = 0.03): Quad {
  const x0 = Math.round(Math.max(0, box.x - pad) * width);
  const y0 = Math.round(Math.max(0, box.y - pad) * height);
  const x1 = Math.round(Math.min(1, box.x + box.width + pad) * width);
  const y1 = Math.round(Math.min(1, box.y + box.height + pad) * height);
  return [
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ];
}

/** Resumo da importação para o topo da tela. */
export function importSummary(status: Pick<ImportStatus, 'pages' | 'questions'> & { paper: Pick<ImportStatus['paper'], 'totalPages'> }) {
  const total = status.paper.totalPages ?? 0;
  const read = status.pages.filter((p) => p.readStatus === 'DONE').length;
  const failed = status.pages.filter((p) => p.readStatus === 'FAILED').length;
  const questions = status.questions.length;
  const figuresPending = status.questions.reduce((sum, q) => sum + q.figures.filter((f) => !f.done).length, 0);
  const withoutAnswer = status.questions.filter((q) => q.type === 'MULTIPLE_CHOICE' && !q.hasAnswer).length;
  const needsReview = status.questions.filter((q) => q.needsReview).length;
  return { total, uploaded: status.pages.length, read, failed, questions, figuresPending, withoutAnswer, needsReview };
}

/**
 * Números que faltam na sequência das questões encontradas (ex.: 91–135 sem
 * a 104): sinal de questão que a leitura não pegou.
 */
export function missingNumbers(numbers: number[]): number[] {
  if (numbers.length < 2) return [];
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const missing: number[] = [];
  for (let n = sorted[0]; n <= sorted[sorted.length - 1]; n++) if (!sorted.includes(n)) missing.push(n);
  return missing;
}

/** Executa `run` em cada item com no máximo `limit` ao mesmo tempo, na ordem de início. */
export async function runPool<T>(items: T[], limit: number, run: (item: T) => Promise<void>, shouldStop: () => boolean = () => false): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length && !shouldStop()) {
      const item = items[next++];
      await run(item);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
}

// ---------------------------------------------------------------------------
// Questões geradas pela LuminIA
// ---------------------------------------------------------------------------

export interface TopicTrend {
  topic: string;
  count: number;
  share: number;
  years: number[];
}

export interface SubjectTrend {
  subject: string;
  count: number;
  share: number;
  topics: TopicTrend[];
}

export interface Trends {
  series: { id: string; name: string; examName: string };
  since: number;
  total: number;
  years: number[];
  subjects: SubjectTrend[];
}

export interface GenerationResult {
  series: { id: string; name: string };
  requested: number;
  published: { id: string; topic: string | null; excerpt: string }[];
  rejected: { excerpt: string; reason: string }[];
  examplesUsed: number;
}

export const MAX_GENERATED = 5;

export interface PdfAnswerKey {
  /** Número → letra (A–E) ou X para anulada, no formato do campo de texto. */
  answers: Record<string, string>;
  /** Números com mais de uma resposta (ex.: inglês e espanhol lado a lado). */
  ambiguous: number[];
}

/**
 * Gabarito tirado do texto de um PDF oficial ("91 B 92 C 129 Anulado"), sem
 * IA. Só conta os números do caderno. Devolve null quando o texto não cobre
 * nem metade deles (PDF escaneado, outro caderno): aí a leitura vai para a IA.
 */
export function answerKeyFromPdfText(text: string, expected: number[]): PdfAnswerKey | null {
  const wanted = new Set(expected);
  const found = new Map<number, string[]>();
  const pattern = /(?<![\d.,])(\d{1,3})\s+((?:(?:[A-E]|X|\*|Anulad[ao]|ANULAD[AO])(?![\p{L}\d])\s*){1,2})/gu;
  for (const match of text.matchAll(pattern)) {
    const number = Number(match[1]);
    if (!wanted.has(number)) continue;
    const letters = match[2].trim().split(/\s+/).map((t) => (/^[A-E]$/.test(t) ? t : 'X'));
    const known = found.get(number) ?? [];
    found.set(number, [...known, ...letters]);
  }
  const answers: Record<string, string> = {};
  const ambiguous: number[] = [];
  for (const [number, letters] of found) {
    if (new Set(letters).size === 1) answers[String(number)] = letters[0];
    else ambiguous.push(number);
  }
  if (Object.keys(answers).length + ambiguous.length < Math.ceil(wanted.size / 2)) return null;
  return { answers, ambiguous: ambiguous.sort((a, b) => a - b) };
}
