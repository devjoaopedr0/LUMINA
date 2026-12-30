/**
 * Formatos de questão do Banco Multibancas (docs/BANCO_MULTIBANCAS.md):
 * valida a resposta cadastrada (answer_data) e corrige a resposta do aluno.
 * Funções puras, sem banco.
 */
import { QuestionType } from '@prisma/client';

export interface TrueFalseStatement {
  /** Rótulo exibido: "I", "01", "a"… */
  label: string;
  text: string;
  correct: boolean;
}

export interface SummationProposition {
  /** Potência de 2: 1, 2, 4, 8, 16, 32, 64. */
  value: number;
  text: string;
  correct: boolean;
}

export type AnswerData =
  | { kind: 'TRUE_FALSE'; statements: TrueFalseStatement[] }
  | { kind: 'SUMMATION'; propositions: SummationProposition[] }
  | { kind: 'NUMERIC'; value: number; tolerance?: number; unit?: string }
  | { kind: 'SHORT_TEXT'; accepted: string[] }
  | { kind: 'DISCURSIVE'; expected: string; rubric?: string }
  | { kind: 'ESSAY'; theme: string; instructions?: string };

/** Resposta do aluno nos formatos sem alternativas. */
export type StudentResponse =
  | { kind: 'TRUE_FALSE'; answers: boolean[] }
  | { kind: 'SUMMATION'; sum: number }
  | { kind: 'NUMERIC'; value: number }
  | { kind: 'SHORT_TEXT'; text: string }
  | { kind: 'DISCURSIVE'; text: string };

export class AnswerDataError extends Error {}

/** Formatos que o aluno responde escolhendo uma alternativa. */
export const ALTERNATIVE_TYPES: QuestionType[] = [QuestionType.MULTIPLE_CHOICE];
/** Formatos corrigidos sem intervenção (a discursiva depende da autoavaliação). */
export const AUTO_GRADED_TYPES: QuestionType[] = [
  QuestionType.MULTIPLE_CHOICE,
  QuestionType.TRUE_FALSE,
  QuestionType.SUMMATION,
  QuestionType.NUMERIC,
  QuestionType.SHORT_TEXT,
];

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  MULTIPLE_CHOICE: 'Múltipla escolha',
  TRUE_FALSE: 'Verdadeiro ou falso',
  SUMMATION: 'Somatório',
  NUMERIC: 'Resposta numérica',
  SHORT_TEXT: 'Resposta curta',
  DISCURSIVE: 'Discursiva',
  ESSAY: 'Redação',
  COMPOSITE: 'Questão com subitens',
};

const SUMMATION_VALUES = [1, 2, 4, 8, 16, 32, 64];
const text = (value: unknown, max: number, field: string): string => {
  if (typeof value !== 'string' || !value.trim()) throw new AnswerDataError(`${field} é obrigatório.`);
  if (value.length > max) throw new AnswerDataError(`${field} passa de ${max} caracteres.`);
  return value.trim();
};
const finite = (value: unknown, field: string): number => {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new AnswerDataError(`${field} precisa ser um número.`);
  return n;
};

/**
 * Valida e normaliza a resposta cadastrada de um formato. MULTIPLE_CHOICE e
 * COMPOSITE não usam answer_data (alternativas e subitens têm tabela própria).
 */
export function parseAnswerData(type: QuestionType, raw: unknown): AnswerData | null {
  if (type === QuestionType.MULTIPLE_CHOICE || type === QuestionType.COMPOSITE) return null;
  const data = (raw ?? {}) as Record<string, unknown>;
  switch (type) {
    case QuestionType.TRUE_FALSE: {
      const list = Array.isArray(data.statements) ? data.statements : [];
      if (list.length < 2 || list.length > 20) throw new AnswerDataError('Verdadeiro ou falso precisa de 2 a 20 afirmações.');
      const statements = list.map((item, i) => {
        const s = (item ?? {}) as Record<string, unknown>;
        if (typeof s.correct !== 'boolean') throw new AnswerDataError(`Marque se a afirmação ${i + 1} é verdadeira ou falsa.`);
        return { label: typeof s.label === 'string' && s.label.trim() ? s.label.trim().slice(0, 10) : String(i + 1), text: text(s.text, 2000, `O texto da afirmação ${i + 1}`), correct: s.correct };
      });
      return { kind: 'TRUE_FALSE', statements };
    }
    case QuestionType.SUMMATION: {
      const list = Array.isArray(data.propositions) ? data.propositions : [];
      if (list.length < 2 || list.length > SUMMATION_VALUES.length) throw new AnswerDataError('O somatório precisa de 2 a 7 proposições.');
      const propositions = list.map((item, i) => {
        const p = (item ?? {}) as Record<string, unknown>;
        const value = p.value === undefined ? SUMMATION_VALUES[i] : finite(p.value, `O valor da proposição ${i + 1}`);
        if (value !== SUMMATION_VALUES[i]) throw new AnswerDataError(`A proposição ${i + 1} deve valer ${String(SUMMATION_VALUES[i]).padStart(2, '0')}.`);
        if (typeof p.correct !== 'boolean') throw new AnswerDataError(`Marque se a proposição ${String(value).padStart(2, '0')} é correta.`);
        return { value, text: text(p.text, 2000, `O texto da proposição ${String(value).padStart(2, '0')}`), correct: p.correct };
      });
      if (!propositions.some((p) => p.correct)) throw new AnswerDataError('Ao menos uma proposição precisa ser correta.');
      return { kind: 'SUMMATION', propositions };
    }
    case QuestionType.NUMERIC: {
      const value = finite(data.value, 'A resposta');
      const tolerance = data.tolerance === undefined || data.tolerance === null || data.tolerance === '' ? undefined : Math.abs(finite(data.tolerance, 'A tolerância'));
      const unit = typeof data.unit === 'string' && data.unit.trim() ? data.unit.trim().slice(0, 20) : undefined;
      return { kind: 'NUMERIC', value, ...(tolerance !== undefined ? { tolerance } : {}), ...(unit ? { unit } : {}) };
    }
    case QuestionType.SHORT_TEXT: {
      const accepted = (Array.isArray(data.accepted) ? data.accepted : [])
        .filter((a): a is string => typeof a === 'string' && !!a.trim())
        .map((a) => a.trim().slice(0, 200));
      if (!accepted.length) throw new AnswerDataError('Informe ao menos uma resposta aceita.');
      return { kind: 'SHORT_TEXT', accepted: [...new Set(accepted)].slice(0, 20) };
    }
    case QuestionType.DISCURSIVE:
      return { kind: 'DISCURSIVE', expected: text(data.expected, 10_000, 'A resposta esperada'), ...(typeof data.rubric === 'string' && data.rubric.trim() ? { rubric: data.rubric.trim().slice(0, 5000) } : {}) };
    case QuestionType.ESSAY:
      return { kind: 'ESSAY', theme: text(data.theme, 300, 'O tema da redação'), ...(typeof data.instructions === 'string' && data.instructions.trim() ? { instructions: data.instructions.trim().slice(0, 5000) } : {}) };
    default:
      return null;
  }
}

/** Textos da resposta discursiva (esperada e critérios), que aceitam Markdown e imagens. */
export function discursiveTexts(answerData: unknown): string[] {
  const data = (answerData ?? {}) as Record<string, unknown>;
  return [data.expected, data.rubric].filter((t): t is string => typeof t === 'string');
}

const ASSET_REFERENCE = /asset:([0-9a-f-]{36})/gi;
/** Ids das imagens (`asset:ID`) citadas nos textos. */
export const citedAssets = (texts: (string | null | undefined)[]) =>
  new Set(texts.flatMap((t) => [...(t ?? '').matchAll(ASSET_REFERENCE)].map((m) => m[1].toLowerCase())));

interface AssetCiting {
  stem: string;
  answerData?: unknown;
  alternatives: { text: string }[];
  parts?: AssetCiting[];
}

/**
 * Imagens que não entram na lista do enunciado. A tela mostra no fim dele toda
 * imagem não citada: a figura da resposta esperada entregaria o gabarito, e a
 * do subitem apareceria fora do lugar.
 */
export function assetsOutsideStem(question: AssetCiting): Set<string> {
  const visible = citedAssets([question.stem, ...question.alternatives.map((a) => a.text)]);
  const elsewhere = [
    ...discursiveTexts(question.answerData),
    ...(question.parts ?? []).flatMap((p) => [p.stem, ...p.alternatives.map((a) => a.text), ...discursiveTexts(p.answerData)]),
  ];
  return new Set([...citedAssets(elsewhere)].filter((id) => !visible.has(id)));
}

/** Texto comparável: sem acento, caixa, espaços extras e pontuação final. */
export function normalizeAnswerText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim().replace(/[.;!?]+$/, '').trim();
}

/** Soma correta do somatório (ex.: 01 + 04 + 08 = 13). */
export const correctSum = (propositions: SummationProposition[]) => propositions.filter((p) => p.correct).reduce((sum, p) => sum + p.value, 0);

export interface Grade {
  /** 0 a 1. Nulo na discursiva antes da autoavaliação. */
  score: number | null;
  isCorrect: boolean;
  /** Gabarito para mostrar depois da resposta. */
  expected: unknown;
}

/** Corrige a resposta do aluno. Lança AnswerDataError se ela não combina com o formato. */
export function gradeResponse(answer: AnswerData, raw: unknown): Grade {
  const response = (raw ?? {}) as Record<string, unknown>;
  switch (answer.kind) {
    case 'TRUE_FALSE': {
      const answers = Array.isArray(response.answers) ? response.answers : [];
      if (answers.length !== answer.statements.length || answers.some((a) => typeof a !== 'boolean')) {
        throw new AnswerDataError('Marque V ou F em todas as afirmações.');
      }
      const right = answer.statements.filter((s, i) => s.correct === answers[i]).length;
      const score = right / answer.statements.length;
      return { score, isCorrect: score === 1, expected: answer.statements.map((s) => s.correct) };
    }
    case 'SUMMATION': {
      const sum = finite(response.sum, 'A soma');
      const max = answer.propositions.reduce((total, p) => total + p.value, 0);
      if (!Number.isInteger(sum) || sum < 0 || sum > max) throw new AnswerDataError(`A soma deve ser um inteiro de 0 a ${max}.`);
      const expected = correctSum(answer.propositions);
      return { score: sum === expected ? 1 : 0, isCorrect: sum === expected, expected };
    }
    case 'NUMERIC': {
      const value = finite(response.value, 'A resposta');
      const ok = Math.abs(value - answer.value) <= (answer.tolerance ?? 1e-9);
      return { score: ok ? 1 : 0, isCorrect: ok, expected: { value: answer.value, unit: answer.unit ?? null } };
    }
    case 'SHORT_TEXT': {
      const given = normalizeAnswerText(text(response.text, 500, 'A resposta'));
      const ok = answer.accepted.some((a) => normalizeAnswerText(a) === given);
      return { score: ok ? 1 : 0, isCorrect: ok, expected: answer.accepted[0] };
    }
    case 'DISCURSIVE':
      text(response.text, 20_000, 'A resposta');
      return { score: null, isCorrect: false, expected: { expected: answer.expected, rubric: answer.rubric ?? null } };
    case 'ESSAY':
      throw new AnswerDataError('A redação é enviada pela correção de redação.');
  }
}

/** Autoavaliação da discursiva: errei (0), acertei em parte (0,5), acertei (1). */
export const SELF_SCORES = [0, 0.5, 1] as const;

/** Resposta do aluno em texto, para o contexto da LuminIA. */
export function describeResponse(response: unknown): string {
  const r = (response ?? {}) as Record<string, unknown>;
  if (Array.isArray(r.answers)) return r.answers.map((a, i) => `${i + 1}: ${a ? 'V' : 'F'}`).join(', ');
  if (typeof r.sum === 'number') return `soma ${String(r.sum).padStart(2, '0')}`;
  if (typeof r.value === 'number') return String(r.value);
  if (typeof r.text === 'string') return r.text.slice(0, 1500);
  return 'sem resposta registrada';
}

/** Gabarito em texto, para o contexto da LuminIA (só depois que o aluno respondeu). */
export function describeAnswer(answer: AnswerData): string {
  switch (answer.kind) {
    case 'TRUE_FALSE':
      return answer.statements.map((s) => `${s.label}: ${s.correct ? 'V' : 'F'}`).join(', ');
    case 'SUMMATION':
      return `soma ${String(correctSum(answer.propositions)).padStart(2, '0')} (corretas: ${answer.propositions.filter((p) => p.correct).map((p) => String(p.value).padStart(2, '0')).join(', ')})`;
    case 'NUMERIC':
      return `${answer.value}${answer.unit ? ` ${answer.unit}` : ''}${answer.tolerance ? ` (tolerância ${answer.tolerance})` : ''}`;
    case 'SHORT_TEXT':
      return answer.accepted.join(' / ');
    case 'DISCURSIVE':
      return answer.expected.slice(0, 3000);
    case 'ESSAY':
      return `tema: ${answer.theme}`;
  }
}
