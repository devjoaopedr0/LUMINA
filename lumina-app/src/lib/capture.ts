/**
 * Captura Inteligente de Questões (docs/CAPTURA_INTELIGENTE.md): tipos da
 * API, rótulos e as regras do formulário de conferência. Funções puras
 * (testadas em test/captura-inteligente.check.ts), sem navegador.
 */
import type { AlternativeForm, BankQuestionPayload, PartForm } from '@/lib/exam-bank';
import { answerDataFrom, answerEditorFrom, emptyAnswerEditor, type AnswerEditor, type QuestionType } from './question-formats.ts';

// ---------------------------------------------------------------------------
// Tipos da API
// ---------------------------------------------------------------------------

export type CaptureStatus = 'PENDING' | 'UPLOADED' | 'PROCESSING' | 'COMPLETED' | 'NEEDS_REVIEW' | 'FAILED';
export type PublicationStatus = 'PRIVATE' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'NEEDS_CORRECTION';
export type SourceKind = 'ENEM' | 'VESTIBULAR' | 'BOOK' | 'HANDOUT' | 'SCHOOL' | 'AUTHORED' | 'OTHER' | 'UNKNOWN';
export type VisualKind = 'IMAGEM' | 'GRAFICO' | 'TABELA' | 'DIAGRAMA' | 'MAPA' | 'ILUSTRACAO' | 'FORMULA';

export interface CaptureReading {
  originalNumber: string | null;
  type: QuestionType;
  supportTexts: { text: string; source: string | null }[];
  stem: string;
  instructions: string | null;
  alternatives: { label: string; text: string; complete: boolean }[];
  propositions: { label: string; text: string }[];
  parts: { label: string; stem: string }[];
  visuals: { kind: VisualKind; page: number; description: string; required: boolean; transcribed: boolean }[];
  illegible: string[];
  classification: { area: string | null; subject: string | null; topic: string | null; subtopic: string | null; difficulty: 'FACIL' | 'MEDIA' | 'DIFICIL' | null };
  inferred: string[];
  confidence: number;
  warnings: string[];
  needsReview: boolean;
}

export interface CapturePage {
  id: string;
  pageOrder: number;
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
}

export interface Capture {
  id: string;
  status: CaptureStatus;
  attempts: number;
  attemptsLeft: number;
  createdAt: string;
  updatedAt: string;
  images: CapturePage[];
  reading: CaptureReading | null;
  warnings: string[];
  error: string | null;
  source: SourceDeclaration | null;
  savedQuestionId: string | null;
}

export interface SourceDeclaration {
  kind: SourceKind;
  institution?: string | null;
  year?: number | null;
  semester?: number | null;
  phase?: string | null;
  subject?: string | null;
  originalNumber?: number | null;
  booklet?: string | null;
  sourceUrl?: string | null;
  details?: string | null;
  authorshipDeclared?: boolean;
  licenseAccepted?: boolean;
}

export interface DuplicateView {
  id: string | null;
  score: number;
  level: 'PROBABLE' | 'POSSIBLE';
  reasons: string[];
  visible: boolean;
  excerpt: string | null;
  board: string | null;
  year: number | null;
  number: number | null;
}

export interface PrivateQuestionSummary {
  id: string;
  excerpt: string;
  type: QuestionType;
  answerable: boolean;
  subject: string;
  topic: string;
  createdAt: string;
  source: string | null;
  publicationStatus: PublicationStatus;
  images: number;
  solutions: number;
}

export interface PrivateQuestionDetail {
  question: import('@/lib/api').Question;
  captureId: string | null;
  source: SourceDeclaration | null;
  sourceDescription: string | null;
  reading: { confidence: number | null; inferred: string[]; model: string | null } | null;
  answerable: boolean;
  missing: string[];
  images: { id: string; kind: 'FIGURE' | 'ORIGINAL_PAGE'; position: number; alt: string; mimeType: string }[];
  publication: {
    status: PublicationStatus;
    note: string | null;
    reviewedAt: string | null;
    bankQuestionId: string | null;
    canRequest: boolean;
    blockedReason: string | null;
  };
}

export interface Solution {
  id: string;
  questionId: string;
  content: string;
  method: string | null;
  whiteboard: { elements: unknown[]; appState?: Record<string, unknown> } | null;
  status: 'PUBLISHED' | 'HIDDEN' | 'REMOVED';
  helpfulCount: number;
  editedAt: string | null;
  createdAt: string;
  revisions: number;
  images: { id: string; mimeType: string; position: number }[];
  author: string;
  kind: 'STUDENT_CONTRIBUTION';
  mine: boolean;
  votedByMe: boolean;
}

// ---------------------------------------------------------------------------
// Rótulos
// ---------------------------------------------------------------------------

export const SOURCE_OPTIONS: { value: string; label: string; kind: SourceKind; institution?: string }[] = [
  { value: 'ENEM', label: 'ENEM', kind: 'ENEM' },
  { value: 'FUVEST', label: 'FUVEST', kind: 'VESTIBULAR', institution: 'FUVEST' },
  { value: 'UERJ', label: 'UERJ', kind: 'VESTIBULAR', institution: 'UERJ' },
  { value: 'UECE', label: 'UECE', kind: 'VESTIBULAR', institution: 'UECE' },
  { value: 'UNICAMP', label: 'UNICAMP', kind: 'VESTIBULAR', institution: 'UNICAMP' },
  { value: 'UNESP', label: 'UNESP', kind: 'VESTIBULAR', institution: 'UNESP' },
  { value: 'VESTIBULAR', label: 'Outra instituição ou vestibular', kind: 'VESTIBULAR' },
  { value: 'BOOK', label: 'Livro didático', kind: 'BOOK' },
  { value: 'HANDOUT', label: 'Apostila', kind: 'HANDOUT' },
  { value: 'SCHOOL', label: 'Atividade escolar', kind: 'SCHOOL' },
  { value: 'AUTHORED', label: 'Questão autoral (criada por mim)', kind: 'AUTHORED' },
  { value: 'OTHER', label: 'Outra origem', kind: 'OTHER' },
  { value: 'UNKNOWN', label: 'Não sei a origem', kind: 'UNKNOWN' },
];

export const SOURCE_KIND_LABEL: Record<SourceKind, string> = {
  ENEM: 'ENEM',
  VESTIBULAR: 'Vestibular',
  BOOK: 'Livro didático',
  HANDOUT: 'Apostila',
  SCHOOL: 'Atividade escolar',
  AUTHORED: 'Autoral',
  OTHER: 'Outra origem',
  UNKNOWN: 'Origem desconhecida',
};

/** Contribuição de estudante só vai ao ar depois de conferir os direitos. */
export const RIGHTS_CONFIRM =
  'Esta questão foi enviada por um estudante. Você conferiu o conteúdo com a fonte e que a LUMINA pode publicá-la (prova oficial de divulgação pública ou questão autoral cedida)?';

const KNOWN = new Set(['FUVEST', 'UERJ', 'UECE', 'UNICAMP', 'UNESP']);

/** Opção da lista que corresponde à declaração salva. */
export function sourceOptionOf(source: SourceDeclaration | null | undefined): string {
  if (!source) return '';
  if (source.kind === 'VESTIBULAR') return source.institution && KNOWN.has(source.institution.toUpperCase()) ? source.institution.toUpperCase() : 'VESTIBULAR';
  return source.kind;
}

export const isExamSource = (kind: SourceKind | undefined) => kind === 'ENEM' || kind === 'VESTIBULAR';

export const PUBLICATION_LABEL: Record<PublicationStatus, string> = {
  PRIVATE: 'Só no meu acervo',
  PENDING_REVIEW: 'Em análise para o banco',
  APPROVED: 'Publicada no banco da LUMINA',
  REJECTED: 'Não aprovada para o banco',
  NEEDS_CORRECTION: 'Precisa de correção',
};

export const CAPTURE_STATUS_LABEL: Record<CaptureStatus, string> = {
  PENDING: 'Sem fotos',
  UPLOADED: 'Pronta para reconhecer',
  PROCESSING: 'Reconhecendo…',
  COMPLETED: 'Reconhecida',
  NEEDS_REVIEW: 'Reconhecida, confira com atenção',
  FAILED: 'Não reconhecida',
};

export const VISUAL_LABEL: Record<VisualKind, string> = {
  IMAGEM: 'Imagem',
  GRAFICO: 'Gráfico',
  TABELA: 'Tabela',
  DIAGRAMA: 'Diagrama',
  MAPA: 'Mapa',
  ILUSTRACAO: 'Ilustração',
  FORMULA: 'Fórmula',
};

export const INFERRED_LABEL: Record<string, string> = {
  tipo: 'formato',
  numero_original: 'número da questão',
  area: 'área',
  disciplina: 'disciplina',
  assunto: 'assunto',
  subassunto: 'subassunto',
  dificuldade: 'dificuldade',
};

// ---------------------------------------------------------------------------
// Fotos (conferência antes do envio)
// ---------------------------------------------------------------------------

export const CAPTURE_ACCEPTED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
export const CAPTURE_ACCEPT_ATTR = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
export const CAPTURE_MAX_PAGES = 6;
/** Arquivo original aceito antes de reduzir no aparelho. */
export const CAPTURE_MAX_INPUT_BYTES = 25 * 1024 * 1024;
/** Menor lado mínimo da foto: abaixo disso o texto não fica legível. */
export const CAPTURE_MIN_SIDE = 400;

/** Problema do arquivo escolhido, em linguagem simples (null = ok). */
export function checkPickedFile(file: { type: string; size: number; name: string }, pages: number): string | null {
  if (pages >= CAPTURE_MAX_PAGES) return `A captura já tem ${CAPTURE_MAX_PAGES} páginas, o máximo.`;
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  const typeOk = CAPTURE_ACCEPTED_TYPES.includes(file.type.toLowerCase()) || (!file.type && ['jpg', 'jpeg', 'png', 'webp'].includes(ext));
  if (!typeOk) return 'Formato não aceito. Use uma foto em JPG, PNG ou WEBP.';
  if (file.size === 0) return 'O arquivo está vazio ou corrompido.';
  if (file.size > CAPTURE_MAX_INPUT_BYTES) return 'A foto passa de 25 MB. Escolha uma menor.';
  return null;
}

/** Resolução da foto já aberta. */
export function checkResolution(width: number, height: number): string | null {
  if (!width || !height) return 'Não deu para abrir a imagem: o arquivo parece corrompido.';
  if (Math.min(width, height) < CAPTURE_MIN_SIDE) return 'A foto tem resolução baixa e o texto não ficaria legível. Fotografe mais perto ou use uma imagem maior.';
  return null;
}

/** Move um item da lista (reordenar páginas). */
export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

// ---------------------------------------------------------------------------
// Formulário de conferência
// ---------------------------------------------------------------------------

export interface CaptureForm {
  type: QuestionType;
  subject: string;
  topic: string;
  difficulty: 'FACIL' | 'MEDIA' | 'DIFICIL';
  stem: string;
  explanation: string;
  alternatives: AlternativeForm[];
  answer: AnswerEditor;
  parts: PartForm[];
  /** O aluno sabe a resposta? Sem ela, a questão fica sem correção automática. */
  knowsAnswer: boolean;
}

const blankAlternatives = (n = 5): AlternativeForm[] => Array.from({ length: n }, () => ({ text: '', isCorrect: false, explanation: '' }));

/** Questão já salva no acervo → formulário de edição. */
export function formFromQuestion(q: import('@/lib/api').Question): CaptureForm {
  const type = q.type ?? 'MULTIPLE_CHOICE';
  const parts = (q.parts ?? []).filter((p) => p.status !== 'ARCHIVED');
  const hasKey = (x: { alternatives?: { isCorrect?: boolean | null }[]; answerData?: unknown }) => Boolean(x.alternatives?.some((a) => a.isCorrect)) || (x.answerData !== undefined && x.answerData !== null);
  return {
    type,
    subject: q.subject,
    topic: q.topic,
    difficulty: q.difficulty,
    stem: q.stem,
    explanation: q.explanation ?? '',
    alternatives: q.alternatives.map((a) => ({ text: a.text, isCorrect: Boolean(a.isCorrect), explanation: a.explanation ?? '' })),
    answer: answerEditorFrom(type, q.answerData),
    parts: parts.map((p) => ({
      partLabel: p.partLabel ?? '',
      type: (p.type ?? 'DISCURSIVE') as PartForm['type'],
      stem: p.stem,
      explanation: p.explanation ?? '',
      alternatives: p.alternatives.map((a) => ({ text: a.text, isCorrect: Boolean(a.isCorrect), explanation: a.explanation ?? '' })),
      answer: answerEditorFrom(p.type ?? 'DISCURSIVE', p.answerData),
    })),
    knowsAnswer: type === 'COMPOSITE' ? parts.some(hasKey) : hasKey(q),
  };
}

/** Formulário a partir do reconhecimento. Nunca marca resposta: quem sabe é o aluno. */
export function formFromReading(reading: CaptureReading | null): CaptureForm {
  const answer = emptyAnswerEditor();
  if (!reading) {
    return { type: 'MULTIPLE_CHOICE', subject: '', topic: '', difficulty: 'MEDIA', stem: '', explanation: '', alternatives: blankAlternatives(), answer, parts: [], knowsAnswer: false };
  }
  const stemParts = [...reading.supportTexts.map((t) => (t.source ? `${t.text}\n\n_${t.source}_` : t.text)), reading.stem, ...(reading.instructions ? [`_${reading.instructions}_`] : [])];
  if (reading.type === 'TRUE_FALSE') answer.statements = reading.propositions.map((p) => ({ label: p.label, text: p.text, correct: false }));
  if (reading.type === 'SUMMATION') answer.propositions = reading.propositions.map((p) => ({ text: p.text, correct: false }));
  return {
    type: reading.type,
    subject: reading.classification.subject ?? '',
    topic: [reading.classification.topic, reading.classification.subtopic].filter(Boolean).join(' · '),
    difficulty: reading.classification.difficulty ?? 'MEDIA',
    stem: stemParts.join('\n\n'),
    explanation: '',
    alternatives: reading.alternatives.length ? reading.alternatives.map((a) => ({ text: a.text, isCorrect: false, explanation: '' })) : reading.type === 'MULTIPLE_CHOICE' ? blankAlternatives() : [],
    answer,
    parts: reading.parts.map((p) => ({ partLabel: p.label, type: 'DISCURSIVE', stem: p.stem, explanation: '', alternatives: [], answer: emptyAnswerEditor() })),
    knowsAnswer: false,
  };
}

/** Afirmações/proposições escritas no enunciado quando o aluno não sabe o gabarito (o conteúdo não se perde). */
function statementsText(type: QuestionType, answer: AnswerEditor): string {
  if (type === 'TRUE_FALSE') return answer.statements.filter((s) => s.text.trim()).map((s) => `${s.label.trim()}. ${s.text.trim()}`).join('\n\n');
  if (type === 'SUMMATION') return answer.propositions.filter((p) => p.text.trim()).map((p, i) => `${String(2 ** i).padStart(2, '0')}) ${p.text.trim()}`).join('\n\n');
  return '';
}

/** Enunciado e gabarito de um formato que não é múltipla escolha, com ou sem resposta. */
function stemAndAnswer(type: QuestionType, stem: string, answer: AnswerEditor, knowsAnswer: boolean): { stem: string; answerData?: Record<string, unknown> } {
  const trimmed = stem.trim();
  if (knowsAnswer) return { stem: trimmed, answerData: answerDataFrom(type, answer) };
  const extra = statementsText(type, answer);
  return { stem: extra ? `${trimmed}\n\n${extra}` : trimmed };
}

const altPayload = (list: AlternativeForm[], knowsAnswer: boolean) =>
  list.filter((a) => a.text.trim()).map((a) => ({ text: a.text.trim(), isCorrect: knowsAnswer && a.isCorrect, ...(knowsAnswer && a.explanation.trim() ? { explanation: a.explanation.trim() } : {}) }));

/**
 * Formulário → questão para salvar no acervo. Sem gabarito, a múltipla
 * escolha vai sem alternativa marcada e os outros formatos vão sem resposta
 * (afirmações e proposições passam para o enunciado).
 */
export function capturePayload(form: CaptureForm): BankQuestionPayload {
  const base = {
    type: form.type,
    subject: form.subject.trim(),
    topic: form.topic.trim() || undefined,
    difficulty: form.difficulty,
    explanation: form.explanation.trim() || undefined,
  };
  if (form.type === 'MULTIPLE_CHOICE') return { ...base, stem: form.stem.trim(), alternatives: altPayload(form.alternatives, form.knowsAnswer) };
  if (form.type === 'COMPOSITE') {
    return {
      ...base,
      stem: form.stem.trim(),
      parts: form.parts.map((p) => {
        const label = p.partLabel.trim().toLowerCase();
        if (p.type === 'MULTIPLE_CHOICE') return { partLabel: label, type: p.type, stem: p.stem.trim(), alternatives: altPayload(p.alternatives, form.knowsAnswer) };
        return { partLabel: label, type: p.type, ...stemAndAnswer(p.type, p.stem, p.answer, form.knowsAnswer) };
      }),
    } as BankQuestionPayload;
  }
  return { ...base, ...stemAndAnswer(form.type, form.stem, form.answer, form.knowsAnswer) };
}

/** O que falta para salvar (bloqueia) e o que fica sem correção (só avisa). */
export function formProblems(form: CaptureForm): { blocking: string[]; notes: string[] } {
  const blocking: string[] = [];
  const notes: string[] = [];
  if (form.stem.trim().length < 5) blocking.push('Escreva o enunciado.');
  if (!form.subject.trim()) blocking.push('Informe a disciplina.');
  if (form.type === 'MULTIPLE_CHOICE') {
    const filled = form.alternatives.filter((a) => a.text.trim()).length;
    if (filled < 2) blocking.push('A múltipla escolha precisa de pelo menos 2 alternativas.');
    if (form.knowsAnswer && form.alternatives.filter((a) => a.isCorrect && a.text.trim()).length !== 1) blocking.push('Marque a alternativa correta (ou desmarque "Sei a resposta").');
  }
  if (form.type === 'COMPOSITE' && !form.parts.length) blocking.push('Adicione os subitens.');
  if (form.stem.match(/\[ileg[ií]vel\]/i)) notes.push('Ainda há trechos [ilegível]: corrija olhando a foto, se puder.');
  if (!form.knowsAnswer) notes.push('Sem a resposta, a questão fica no seu acervo para estudar e usar o quadro, mas sem correção automática.');
  return { blocking, notes };
}

/** Marcador de figura recortada ainda não enviada: ![Figura 1](figura:1). */
export const figurePlaceholder = (n: number, alt = `Figura ${n}`) => `![${alt}](figura:${n})`;

/**
 * Põe a figura N no enunciado. Se a LuminIA deixou o marcador "[Figura N]" no
 * lugar da imagem, a figura entra ali (em linha própria); senão, vai para o fim.
 */
export function insertFigure(stem: string, n: number, alt: string): string {
  const image = figurePlaceholder(n, alt || `Figura ${n}`);
  const marker = new RegExp(String.raw`[ \t]*\[(?:figura|imagem|gráfico|grafico)\s*${n}\][ \t]*`, 'i');
  if (marker.test(stem)) return stem.replace(marker, `\n\n${image}\n\n`).replace(/\n{3,}/g, '\n\n');
  return `${stem.trimEnd()}\n\n${image}\n`;
}

/** Troca os marcadores figura:N pelos ids das imagens já enviadas. */
export function replaceFigurePlaceholders(text: string, ids: Map<number, string>): string {
  return text.replace(/\(figura:(\d+)\)/g, (match, n: string) => (ids.has(Number(n)) ? `(asset:${ids.get(Number(n))})` : match));
}

/** Declaração pronta para a API: sem campos vazios (o servidor recusa link vazio, por exemplo). */
export function cleanSource(source: SourceDeclaration): SourceDeclaration {
  const out: Record<string, unknown> = { kind: source.kind };
  for (const [key, value] of Object.entries(source)) {
    if (key === 'kind' || value === null || value === undefined) continue;
    if (typeof value === 'string') {
      if (value.trim()) out[key] = value.trim();
    } else out[key] = value;
  }
  return out as unknown as SourceDeclaration;
}

/** Declaração completa para pedir publicação? (o servidor confere de novo). */
export function publicationBlock(source: SourceDeclaration | null): string | null {
  if (!source) return 'Informe a origem da questão.';
  if (isExamSource(source.kind)) {
    if (source.kind === 'VESTIBULAR' && !source.institution?.trim()) return 'Informe a instituição da prova.';
    if (!source.year) return 'Informe o ano da prova.';
    return null;
  }
  if (source.kind === 'AUTHORED') {
    if (!source.authorshipDeclared) return 'Confirme que a questão foi escrita por você.';
    if (!source.licenseAccepted) return 'Para compartilhar, autorize a LUMINA a publicar a sua questão.';
    return null;
  }
  return 'Questões desta origem ficam só no seu acervo: a LUMINA não tem autorização para distribuir o conteúdo.';
}

// ---------------------------------------------------------------------------
// Moderação (gestor do banco)
// ---------------------------------------------------------------------------

export type ReportReason = 'INCORRECT' | 'INAPPROPRIATE' | 'COPYRIGHT' | 'DUPLICATE' | 'CORRECTION' | 'OTHER';

export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  INCORRECT: 'Está errada',
  INAPPROPRIATE: 'Conteúdo impróprio',
  COPYRIGHT: 'Direitos autorais',
  DUPLICATE: 'Repetida',
  CORRECTION: 'Sugestão de correção',
  OTHER: 'Outro motivo',
};

export interface ContentReportView {
  id: string;
  reason: ReportReason;
  details: string | null;
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED';
  resolutionNote: string | null;
  createdAt: string;
  reporter: string;
  question: { id: string; excerpt: string } | null;
  solution: { id: string; questionId: string; content: string; method: string | null; status: Solution['status']; reportCount: number; author: string } | null;
}

export interface ContributionView {
  id: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'NEEDS_CORRECTION' | 'WITHDRAWN';
  sourceKind: SourceKind;
  sourceDeclaration: SourceDeclaration | null;
  rightsBasis: string | null;
  duplicatesJson: DuplicateView[] | null;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  bankQuestionId: string | null;
  author: string;
  bankQuestion: { stem: string; type: QuestionType; subject: string; status: string } | null;
}
