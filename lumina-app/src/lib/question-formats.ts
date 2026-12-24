/**
 * Formatos do Banco Multibancas no app (docs/BANCO_MULTIBANCAS.md): monta a
 * resposta do aluno para a API e descreve o gabarito que volta depois de
 * responder. Funções puras, testadas em test/banco-multibancas.check.ts.
 */
export type QuestionType =
  | 'MULTIPLE_CHOICE'
  | 'TRUE_FALSE'
  | 'SUMMATION'
  | 'NUMERIC'
  | 'SHORT_TEXT'
  | 'DISCURSIVE'
  | 'ESSAY'
  | 'COMPOSITE';

export type QuestionStatus = 'DRAFT' | 'IN_REVIEW' | 'PUBLISHED' | 'REJECTED' | 'ARCHIVED';
export type QuestionAnswerStatus = 'UNVERIFIED' | 'OFFICIAL' | 'REVIEWED' | 'DISPUTED';

export const TYPE_LABEL: Record<QuestionType, string> = {
  MULTIPLE_CHOICE: 'Múltipla escolha',
  TRUE_FALSE: 'Verdadeiro ou falso',
  SUMMATION: 'Somatório',
  NUMERIC: 'Resposta numérica',
  SHORT_TEXT: 'Resposta curta',
  DISCURSIVE: 'Discursiva',
  ESSAY: 'Redação',
  COMPOSITE: 'Questão com subitens',
};

export const STATUS_LABEL: Record<QuestionStatus, string> = {
  DRAFT: 'Rascunho',
  IN_REVIEW: 'Em revisão',
  PUBLISHED: 'Publicada',
  REJECTED: 'Rejeitada',
  ARCHIVED: 'Arquivada',
};

export const ANSWER_STATUS_LABEL: Record<QuestionAnswerStatus, string> = {
  UNVERIFIED: 'Gabarito não verificado',
  OFFICIAL: 'Gabarito oficial',
  REVIEWED: 'Gabarito revisado pela equipe',
  DISPUTED: 'Gabarito contestado',
};

/** Para onde cada situação pode ir (o servidor confere de novo). */
export const STATUS_NEXT: Record<QuestionStatus, QuestionStatus[]> = {
  DRAFT: ['IN_REVIEW', 'ARCHIVED'],
  IN_REVIEW: ['PUBLISHED', 'REJECTED', 'DRAFT'],
  REJECTED: ['DRAFT', 'ARCHIVED'],
  PUBLISHED: ['IN_REVIEW', 'ARCHIVED'],
  ARCHIVED: ['DRAFT'],
};

export const STATUS_ACTION: Record<QuestionStatus, string> = {
  DRAFT: 'Voltar a rascunho',
  IN_REVIEW: 'Enviar para revisão',
  PUBLISHED: 'Aprovar e publicar',
  REJECTED: 'Rejeitar',
  ARCHIVED: 'Arquivar',
};

export interface QuestionFormat {
  statements?: { label: string; text: string }[];
  propositions?: { value: number; text: string }[];
  unit?: string | null;
  theme?: string;
  instructions?: string | null;
}

/** O que o aluno preencheu, antes de virar a resposta da API. */
export interface ResponseDraft {
  answers?: (boolean | null)[];
  selected?: number[];
  value?: string;
  text?: string;
}

export type BuiltResponse = { ok: true; response: Record<string, unknown> } | { ok: false; message: string };

/** Formatos que o aluno responde dentro do card. Redação e questão-mãe não. */
export const answerableInline = (type: QuestionType) => type !== 'ESSAY' && type !== 'COMPOSITE';

export const twoDigits = (n: number) => String(n).padStart(2, '0');

/** Monta a resposta para POST /questions/:id/attempt, ou diz o que falta. */
export function buildResponse(type: QuestionType, format: QuestionFormat | null | undefined, draft: ResponseDraft): BuiltResponse {
  switch (type) {
    case 'TRUE_FALSE': {
      const total = format?.statements?.length ?? 0;
      const answers = draft.answers ?? [];
      if (answers.length !== total || answers.some((a) => a === null || a === undefined)) return { ok: false, message: 'Marque V ou F em todas as afirmações.' };
      return { ok: true, response: { answers } };
    }
    case 'SUMMATION': {
      const sum = (draft.selected ?? []).reduce((total, value) => total + value, 0);
      return { ok: true, response: { sum } };
    }
    case 'NUMERIC': {
      const raw = (draft.value ?? '').trim().replace(/\s/g, '');
      // Aceita vírgula decimal e ponto de milhar ("1.234,5").
      const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
      const value = Number(normalized);
      if (!raw || !Number.isFinite(value)) return { ok: false, message: 'Digite um número (use vírgula para decimais).' };
      return { ok: true, response: { value } };
    }
    case 'SHORT_TEXT':
    case 'DISCURSIVE': {
      const text = (draft.text ?? '').trim();
      if (!text) return { ok: false, message: 'Escreva sua resposta.' };
      return { ok: true, response: { text } };
    }
    default:
      return { ok: false, message: 'Este formato não é respondido aqui.' };
  }
}

/** Gabarito que volta da API, em texto para o aluno. */
export function describeExpected(type: QuestionType, expected: unknown, format?: QuestionFormat | null): string {
  if (expected === null || expected === undefined) return '';
  switch (type) {
    case 'TRUE_FALSE': {
      const list = Array.isArray(expected) ? expected : [];
      return list.map((v, i) => `${format?.statements?.[i]?.label ?? i + 1}: ${v ? 'V' : 'F'}`).join(' · ');
    }
    case 'SUMMATION':
      return typeof expected === 'number' ? `Soma ${twoDigits(expected)} (${sumParts(expected).map(twoDigits).join(' + ') || 'nenhuma'})` : '';
    case 'NUMERIC': {
      const e = expected as { value?: number; unit?: string | null };
      return typeof e.value === 'number' ? `${e.value.toLocaleString('pt-BR')}${e.unit ? ` ${e.unit}` : ''}` : '';
    }
    case 'SHORT_TEXT':
      return typeof expected === 'string' ? expected : '';
    case 'DISCURSIVE': {
      const e = expected as { expected?: string };
      return e.expected ?? '';
    }
    default:
      return '';
  }
}

/** Critérios de correção da discursiva; vazio quando a questão não tem. */
export function describeRubric(expected: unknown): string {
  const rubric = (expected as { rubric?: unknown } | null | undefined)?.rubric;
  return typeof rubric === 'string' ? rubric : '';
}

/** 13 → [1, 4, 8]: as proposições que formam a soma. */
export function sumParts(sum: number): number[] {
  const parts: number[] = [];
  for (let value = 1; value <= 64; value *= 2) if (sum & value) parts.push(value);
  return parts;
}

/** Nota em texto: "Acertou 3 de 4 afirmações", "Acertou", "Errou". */
export function scoreSummary(type: QuestionType, score: number | null | undefined, format?: QuestionFormat | null): string {
  if (score === null || score === undefined) return 'Compare com a resposta esperada e avalie a sua.';
  if (type === 'TRUE_FALSE' && format?.statements?.length) {
    const total = format.statements.length;
    const right = Math.round(score * total);
    return right === total ? 'Acertou todas as afirmações!' : `Acertou ${right} de ${total} afirmações.`;
  }
  if (type === 'DISCURSIVE') return score === 1 ? 'Você marcou: acertei.' : score === 0.5 ? 'Você marcou: acertei em parte.' : 'Você marcou: errei.';
  return score === 1 ? 'Acertou!' : 'Errou.';
}

export const SELF_ASSESSMENT = [
  { score: 1, label: 'Acertei' },
  { score: 0.5, label: 'Acertei em parte' },
  { score: 0, label: 'Errei' },
] as const;

// ---------------------------------------------------------------------------
// Editor do banco: rascunho do formulário → answerData da API
// ---------------------------------------------------------------------------

export interface AnswerEditor {
  statements: { label: string; text: string; correct: boolean }[];
  propositions: { text: string; correct: boolean }[];
  numericValue: string;
  numericTolerance: string;
  numericUnit: string;
  accepted: string;
  expected: string;
  rubric: string;
  theme: string;
  instructions: string;
}

export const emptyAnswerEditor = (): AnswerEditor => ({
  statements: [
    { label: 'I', text: '', correct: true },
    { label: 'II', text: '', correct: false },
  ],
  propositions: [
    { text: '', correct: true },
    { text: '', correct: false },
  ],
  numericValue: '',
  numericTolerance: '',
  numericUnit: '',
  accepted: '',
  expected: '',
  rubric: '',
  theme: '',
  instructions: '',
});

/** answerData salvo → campos do editor. */
export function answerEditorFrom(type: QuestionType, data: unknown): AnswerEditor {
  const editor = emptyAnswerEditor();
  const d = (data ?? {}) as Record<string, unknown>;
  if (type === 'TRUE_FALSE' && Array.isArray(d.statements)) editor.statements = d.statements as AnswerEditor['statements'];
  if (type === 'SUMMATION' && Array.isArray(d.propositions)) editor.propositions = (d.propositions as { text: string; correct: boolean }[]).map(({ text, correct }) => ({ text, correct }));
  if (type === 'NUMERIC') {
    editor.numericValue = d.value === undefined ? '' : String(d.value).replace('.', ',');
    editor.numericTolerance = d.tolerance === undefined ? '' : String(d.tolerance).replace('.', ',');
    editor.numericUnit = typeof d.unit === 'string' ? d.unit : '';
  }
  if (type === 'SHORT_TEXT' && Array.isArray(d.accepted)) editor.accepted = (d.accepted as string[]).join('\n');
  if (type === 'DISCURSIVE') {
    editor.expected = typeof d.expected === 'string' ? d.expected : '';
    editor.rubric = typeof d.rubric === 'string' ? d.rubric : '';
  }
  if (type === 'ESSAY') {
    editor.theme = typeof d.theme === 'string' ? d.theme : '';
    editor.instructions = typeof d.instructions === 'string' ? d.instructions : '';
  }
  return editor;
}

/** Campos do editor → answerData para a API (o servidor valida de novo). */
export function answerDataFrom(type: QuestionType, editor: AnswerEditor): Record<string, unknown> | undefined {
  const num = (v: string) => (v.trim() ? Number(v.trim().replace(/\./g, '').replace(',', '.')) : undefined);
  switch (type) {
    case 'TRUE_FALSE':
      return { statements: editor.statements.map((s) => ({ label: s.label.trim(), text: s.text.trim(), correct: s.correct })) };
    case 'SUMMATION':
      return { propositions: editor.propositions.map((p, i) => ({ value: 2 ** i, text: p.text.trim(), correct: p.correct })) };
    case 'NUMERIC':
      return { value: num(editor.numericValue), tolerance: num(editor.numericTolerance), unit: editor.numericUnit.trim() || undefined };
    case 'SHORT_TEXT':
      return { accepted: editor.accepted.split('\n').map((a) => a.trim()).filter(Boolean) };
    case 'DISCURSIVE':
      return { expected: editor.expected.trim(), rubric: editor.rubric.trim() || undefined };
    case 'ESSAY':
      return { theme: editor.theme.trim(), instructions: editor.instructions.trim() || undefined };
    default:
      return undefined;
  }
}

/** Soma que o editor está montando, para conferir antes de salvar. */
export const editorSum = (editor: AnswerEditor) => editor.propositions.reduce((sum, p, i) => sum + (p.correct ? 2 ** i : 0), 0);
