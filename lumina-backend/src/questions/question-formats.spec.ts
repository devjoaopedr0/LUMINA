import { describe, expect, it } from 'vitest';
import { QuestionSourceType, QuestionType } from '@prisma/client';
import {
  AnswerDataError,
  correctSum,
  describeAnswer,
  describeResponse,
  gradeResponse,
  normalizeAnswerText,
  parseAnswerData,
} from './question-formats';
import { formatView, originKind, provenanceView, safeAnswerData } from './question-view';

describe('formatos do Banco Multibancas', () => {
  describe('parseAnswerData', () => {
    it('múltipla escolha e subitens não usam answer_data', () => {
      expect(parseAnswerData(QuestionType.MULTIPLE_CHOICE, { qualquer: 1 })).toBeNull();
      expect(parseAnswerData(QuestionType.COMPOSITE, null)).toBeNull();
    });

    it('V/F exige de 2 a 20 afirmações com a marcação', () => {
      expect(() => parseAnswerData(QuestionType.TRUE_FALSE, { statements: [{ text: 'a', correct: true }] })).toThrow(AnswerDataError);
      expect(() => parseAnswerData(QuestionType.TRUE_FALSE, { statements: [{ text: 'a', correct: true }, { text: 'b' }] })).toThrow('afirmação 2');
      expect(parseAnswerData(QuestionType.TRUE_FALSE, { statements: [{ text: ' a ', correct: true }, { label: 'II', text: 'b', correct: false }] })).toEqual({
        kind: 'TRUE_FALSE',
        statements: [
          { label: '1', text: 'a', correct: true },
          { label: 'II', text: 'b', correct: false },
        ],
      });
    });

    it('somatório usa 01, 02, 04… em ordem e precisa de uma correta', () => {
      const data = parseAnswerData(QuestionType.SUMMATION, {
        propositions: [
          { text: 'a', correct: true },
          { text: 'b', correct: false },
          { text: 'c', correct: true },
        ],
      });
      expect(data).toMatchObject({ kind: 'SUMMATION', propositions: [{ value: 1 }, { value: 2 }, { value: 4 }] });
      expect(() => parseAnswerData(QuestionType.SUMMATION, { propositions: [{ value: 1, text: 'a', correct: true }, { value: 3, text: 'b', correct: false }] })).toThrow('deve valer 02');
      expect(() => parseAnswerData(QuestionType.SUMMATION, { propositions: [{ text: 'a', correct: false }, { text: 'b', correct: false }] })).toThrow('Ao menos uma');
    });

    it('numérica aceita vírgula decimal, tolerância e unidade', () => {
      expect(parseAnswerData(QuestionType.NUMERIC, { value: '2,5', tolerance: '-0,1', unit: ' m/s ' })).toEqual({ kind: 'NUMERIC', value: 2.5, tolerance: 0.1, unit: 'm/s' });
      expect(() => parseAnswerData(QuestionType.NUMERIC, { value: 'abc' })).toThrow(AnswerDataError);
    });

    it('resposta curta remove repetidas e exige ao menos uma', () => {
      expect(parseAnswerData(QuestionType.SHORT_TEXT, { accepted: ['Mitose', 'Mitose', ' '] })).toEqual({ kind: 'SHORT_TEXT', accepted: ['Mitose'] });
      expect(() => parseAnswerData(QuestionType.SHORT_TEXT, { accepted: [] })).toThrow(AnswerDataError);
    });

    it('discursiva e redação', () => {
      expect(parseAnswerData(QuestionType.DISCURSIVE, { expected: 'Resposta', rubric: 'Critério' })).toEqual({ kind: 'DISCURSIVE', expected: 'Resposta', rubric: 'Critério' });
      expect(parseAnswerData(QuestionType.ESSAY, { theme: 'Tema' })).toEqual({ kind: 'ESSAY', theme: 'Tema' });
      expect(() => parseAnswerData(QuestionType.DISCURSIVE, {})).toThrow(AnswerDataError);
    });
  });

  describe('gradeResponse', () => {
    const vf = parseAnswerData(QuestionType.TRUE_FALSE, {
      statements: [
        { text: 'a', correct: true },
        { text: 'b', correct: false },
        { text: 'c', correct: true },
        { text: 'd', correct: false },
      ],
    })!;
    const sum = parseAnswerData(QuestionType.SUMMATION, {
      propositions: [
        { text: 'a', correct: true },
        { text: 'b', correct: false },
        { text: 'c', correct: true },
        { text: 'd', correct: true },
      ],
    })!;

    it('V/F dá nota parcial', () => {
      expect(gradeResponse(vf, { answers: [true, false, true, false] })).toMatchObject({ score: 1, isCorrect: true });
      expect(gradeResponse(vf, { answers: [true, true, true, true] })).toMatchObject({ score: 0.5, isCorrect: false });
      expect(() => gradeResponse(vf, { answers: [true] })).toThrow(AnswerDataError);
    });

    it('somatório exige a soma exata', () => {
      expect(correctSum((sum as any).propositions)).toBe(13);
      expect(gradeResponse(sum, { sum: 13 })).toMatchObject({ score: 1, isCorrect: true, expected: 13 });
      expect(gradeResponse(sum, { sum: 5 })).toMatchObject({ score: 0, isCorrect: false });
      expect(() => gradeResponse(sum, { sum: 99 })).toThrow('de 0 a 15');
      expect(() => gradeResponse(sum, { sum: 2.5 })).toThrow(AnswerDataError);
    });

    it('numérica respeita a tolerância', () => {
      const n = parseAnswerData(QuestionType.NUMERIC, { value: 9.8, tolerance: 0.05 })!;
      expect(gradeResponse(n, { value: '9,83' })).toMatchObject({ isCorrect: true });
      expect(gradeResponse(n, { value: 9.9 })).toMatchObject({ isCorrect: false });
      const exact = parseAnswerData(QuestionType.NUMERIC, { value: 0.3 })!;
      expect(gradeResponse(exact, { value: 0.1 + 0.2 })).toMatchObject({ isCorrect: true });
    });

    it('resposta curta ignora acento, caixa e ponto final', () => {
      const t = parseAnswerData(QuestionType.SHORT_TEXT, { accepted: ['Meiose'] })!;
      expect(normalizeAnswerText('  MEIÓSE. ')).toBe('meiose');
      expect(gradeResponse(t, { text: 'meióse.' })).toMatchObject({ isCorrect: true });
      expect(gradeResponse(t, { text: 'mitose' })).toMatchObject({ isCorrect: false });
    });

    it('discursiva espera a autoavaliação; redação vai pela correção de redação', () => {
      const d = parseAnswerData(QuestionType.DISCURSIVE, { expected: 'X' })!;
      expect(gradeResponse(d, { text: 'minha resposta' })).toEqual({ score: null, isCorrect: false, expected: { expected: 'X', rubric: null } });
      expect(() => gradeResponse(d, { text: '' })).toThrow(AnswerDataError);
      const e = parseAnswerData(QuestionType.ESSAY, { theme: 'T' })!;
      expect(() => gradeResponse(e, { text: 'x' })).toThrow('correção de redação');
    });

    it('descrições para a LuminIA', () => {
      expect(describeResponse({ answers: [true, false] })).toBe('1: V, 2: F');
      expect(describeResponse({ sum: 5 })).toBe('soma 05');
      expect(describeAnswer(sum)).toContain('soma 13');
    });
  });

  describe('visão do aluno', () => {
    it('não leva o gabarito', () => {
      const raw = { propositions: [{ text: 'a', correct: true }, { text: 'b', correct: false }] };
      expect(formatView(QuestionType.SUMMATION, raw)).toEqual({ propositions: [{ value: 1, text: 'a' }, { value: 2, text: 'b' }] });
      expect(formatView(QuestionType.NUMERIC, { value: 3, unit: 'kg' })).toEqual({ unit: 'kg' });
      expect(formatView(QuestionType.SHORT_TEXT, { accepted: ['x'] })).toEqual({});
      expect(formatView(QuestionType.MULTIPLE_CHOICE, null)).toBeNull();
    });

    it('answer_data corrompido não derruba a página', () => {
      expect(safeAnswerData(QuestionType.TRUE_FALSE, { statements: 'quebrado' })).toBeNull();
      expect(formatView(QuestionType.TRUE_FALSE, { statements: 'quebrado' })).toBeNull();
    });

    it('separa oficial, autoral, licenciada e contribuição', () => {
      expect(originKind(QuestionSourceType.OFFICIAL)).toBe('OFFICIAL');
      expect(originKind(QuestionSourceType.PARTNER)).toBe('AUTHORED');
      expect(originKind(QuestionSourceType.CONTRIBUTION)).toBe('CONTRIBUTION');
      const view = provenanceView({ sourceType: QuestionSourceType.LICENSED, examNumber: 7, license: 'CC BY 4.0' });
      expect(view).toMatchObject({ origin: 'LICENSED', originLabel: 'Licenciada', board: null, originalNumber: 7, license: 'CC BY 4.0' });
    });
  });
});
