import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QuestionStatus, QuestionType } from '@prisma/client';
import {
  answerSignature,
  assertTransition,
  BankRuleError,
  diffFields,
  figureMarkerProblems,
  paperEditionKey,
  parseOfficialAnswer,
  publishProblems,
} from './exam-bank.rules';
import { ExamBankService, matchesMime } from './exam-bank.service';

describe('regras do Banco Multibancas', () => {
  it('segue o ciclo rascunho → revisão → publicada', () => {
    expect(() => assertTransition(QuestionStatus.DRAFT, QuestionStatus.IN_REVIEW)).not.toThrow();
    expect(() => assertTransition(QuestionStatus.IN_REVIEW, QuestionStatus.PUBLISHED)).not.toThrow();
    expect(() => assertTransition(QuestionStatus.DRAFT, QuestionStatus.PUBLISHED)).toThrow(BankRuleError);
    expect(() => assertTransition(QuestionStatus.PUBLISHED, QuestionStatus.PUBLISHED)).toThrow('já está');
  });

  it('rejeitar exige motivo', () => {
    expect(() => assertTransition(QuestionStatus.IN_REVIEW, QuestionStatus.REJECTED)).toThrow('Explique');
    expect(() => assertTransition(QuestionStatus.IN_REVIEW, QuestionStatus.REJECTED, 'Enunciado incompleto')).not.toThrow();
  });

  it('só publica com gabarito completo', () => {
    const base = { stem: 'Enunciado da questão', subject: 'Física', answerData: null, alternatives: [] };
    expect(publishProblems({ ...base, type: QuestionType.MULTIPLE_CHOICE, alternatives: [{ isCorrect: true }, { isCorrect: false }] })).toEqual([]);
    expect(publishProblems({ ...base, type: QuestionType.MULTIPLE_CHOICE, alternatives: [{ isCorrect: false }, { isCorrect: false }] })).toEqual([
      'marque exatamente uma alternativa correta.',
    ]);
    expect(publishProblems({ ...base, type: QuestionType.NUMERIC })[0]).toContain('precisa ser um número');
    expect(publishProblems({ ...base, type: QuestionType.NUMERIC, answerData: { value: 3 } })).toEqual([]);
    expect(publishProblems({ ...base, subject: '', type: QuestionType.NUMERIC, answerData: { value: 3 } })).toEqual(['Falta a disciplina.']);
  });

  it('questão com subitens confere cada subitem', () => {
    const problems = publishProblems({
      type: QuestionType.COMPOSITE,
      stem: 'Texto-base comum',
      subject: 'Química',
      answerData: null,
      alternatives: [],
      parts: [
        { type: QuestionType.DISCURSIVE, partLabel: 'a', stem: 'Explique o fenômeno', subject: '', answerData: { expected: 'Resposta' }, alternatives: [] },
        { type: QuestionType.SHORT_TEXT, partLabel: 'b', stem: 'Nomeie o composto', subject: '', answerData: { accepted: [] }, alternatives: [] },
      ],
    });
    expect(problems).toEqual(['Subitem b: Informe ao menos uma resposta aceita.']);
    expect(publishProblems({ type: QuestionType.COMPOSITE, stem: 'Texto-base comum', subject: 'Química', answerData: null, alternatives: [], parts: [] })).toEqual([
      'Questão com subitens precisa de ao menos um subitem.',
    ]);
  });

  it('histórico guarda só o que mudou, com textos longos resumidos', () => {
    const changes = diffFields({ stem: 'a', year: 2023, subject: 'Física' }, { stem: 'x'.repeat(400), year: 2023 });
    expect(Object.keys(changes)).toEqual(['stem']);
    expect((changes.stem.to as string).length).toBe(301);
  });

  it('assinatura do gabarito muda quando a correta muda', () => {
    const a = answerSignature({ answerData: null, alternatives: [{ text: 'x', isCorrect: true }, { text: 'y', isCorrect: false }] });
    const b = answerSignature({ answerData: null, alternatives: [{ text: 'x', isCorrect: false }, { text: 'y', isCorrect: true }] });
    expect(a).not.toBe(b);
  });

  it('lê o gabarito oficial em letra, número ou anulada', () => {
    expect(parseOfficialAnswer('c')).toBe(3);
    expect(parseOfficialAnswer(5)).toBe(5);
    expect(parseOfficialAnswer('X')).toBe('ANNULLED');
    expect(parseOfficialAnswer('anulada')).toBe('ANNULLED');
    expect(parseOfficialAnswer('G')).toBeNull();
    expect(parseOfficialAnswer(7)).toBeNull();
  });

  it('identifica o caderno dentro do ano', () => {
    expect(paperEditionKey([null, '1ª fase', 'Prova V', '', 'Inglês'])).toBe('1ª fase · Prova V · Inglês');
  });

  it('confere a assinatura da imagem', () => {
    expect(matchesMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]), 'image/png')).toBe(true);
    expect(matchesMime(Buffer.from('<svg onload=alert(1)>'), 'image/png')).toBe(false);
    expect(matchesMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBe(true);
  });
});

describe('ExamBankService', () => {
  let prisma: any;
  let access: any;
  let questions: any;
  let service: ExamBankService;

  const draft = {
    id: 'q-1',
    workspaceId: 'bank',
    parentId: null,
    type: QuestionType.MULTIPLE_CHOICE,
    status: QuestionStatus.IN_REVIEW,
    stem: 'Enunciado completo',
    subject: 'Física',
    answerData: null,
    answerStatus: 'UNVERIFIED',
    alternatives: [
      { position: 1, text: 'a', isCorrect: false },
      { position: 2, text: 'b', isCorrect: true },
    ],
    parts: [],
    examPaperQuestions: [],
  };

  beforeEach(() => {
    prisma = {
      $transaction: vi.fn((cb: any) => cb(prisma)),
      question: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
      questionRevision: { create: vi.fn() },
      questionAlternative: { updateMany: vi.fn() },
      questionContribution: { findFirst: vi.fn(async () => null), update: vi.fn() },
      examPaper: { findUnique: vi.fn(), update: vi.fn() },
    };
    access = {
      getBankWorkspace: vi.fn().mockResolvedValue({ id: 'bank' }),
      assertCanManage: vi.fn().mockResolvedValue(undefined),
    };
    questions = { findById: vi.fn().mockResolvedValue({ id: 'q-1' }) };
    service = new ExamBankService(prisma, access, questions, {} as any);
  });

  it('quem não gerencia o banco não mexe nele', async () => {
    access.assertCanManage.mockRejectedValue(new ForbiddenException());
    await expect(service.summary('aluno')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('aprovar publica a questão e os subitens, registra revisor e histórico', async () => {
    prisma.question.findFirst.mockResolvedValue(draft);
    await service.changeStatus('admin', 'q-1', { status: QuestionStatus.PUBLISHED, note: 'Conferida' });
    expect(prisma.question.update).toHaveBeenCalledWith({
      where: { id: 'q-1' },
      data: expect.objectContaining({ status: 'PUBLISHED', reviewedById: 'admin', reviewNote: 'Conferida', publishedAt: expect.any(Date) }),
    });
    expect(prisma.question.updateMany).toHaveBeenCalledWith({
      where: { parentId: 'q-1', status: { not: 'ARCHIVED' } },
      data: expect.objectContaining({ status: 'PUBLISHED' }),
    });
    expect(prisma.questionRevision.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ action: 'STATUS_CHANGED', changes: { status: { from: 'IN_REVIEW', to: 'PUBLISHED' } }, note: 'Conferida' }),
    });
  });

  it('não publica sem gabarito', async () => {
    prisma.question.findFirst.mockResolvedValue({ ...draft, alternatives: draft.alternatives.map((a) => ({ ...a, isCorrect: false })) });
    await expect(service.changeStatus('admin', 'q-1', { status: QuestionStatus.PUBLISHED })).rejects.toThrow('Ainda não dá para publicar');
    expect(prisma.question.update).not.toHaveBeenCalled();
  });

  it('gabarito oficial confirma, contesta e aponta anuladas sem trocar a resposta', async () => {
    const mc = (id: string, correct: number) => ({
      id,
      type: QuestionType.MULTIPLE_CHOICE,
      answerStatus: 'UNVERIFIED',
      alternatives: [1, 2, 3, 4, 5].map((position) => ({ position, isCorrect: position === correct })),
    });
    prisma.examPaper.findUnique.mockResolvedValue({
      id: 'paper-1',
      gabaritoJson: null,
      questions: [
        { number: 1, question: mc('q-1', 3) },
        { number: 2, question: mc('q-2', 1) },
        { number: 3, question: mc('q-3', 2) },
        // Lida do PDF, ainda sem resposta: o gabarito oficial preenche.
        { number: 5, question: mc('q-5', 0) },
      ],
    });
    const report = await service.applyAnswerKey('admin', 'paper-1', { answers: { '1': 'C', '2': 'B', '3': 'X', '4': 'A', '5': 'D' } });
    expect(report).toEqual({ saved: 5, confirmed: [1, 5], filled: [5], disputed: [2], annulled: [3], withoutQuestion: [4] });
    expect(prisma.examPaper.update).toHaveBeenCalledWith({ where: { id: 'paper-1' }, data: { gabaritoJson: { '1': 3, '2': 2, '3': null, '4': 1, '5': 4 } } });
    expect(prisma.questionAlternative.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.questionAlternative.updateMany).toHaveBeenCalledWith({ where: { questionId: 'q-5', position: 4 }, data: { isCorrect: true } });
    expect(prisma.question.update).toHaveBeenCalledWith({ where: { id: 'q-5' }, data: { answerStatus: 'OFFICIAL' } });
    expect(prisma.question.update).toHaveBeenCalledWith({ where: { id: 'q-1' }, data: { answerStatus: 'OFFICIAL' } });
    expect(prisma.question.update).toHaveBeenCalledWith({ where: { id: 'q-2' }, data: { answerStatus: 'DISPUTED' } });
    // a alternativa correta já marcada nunca é trocada automaticamente
    expect(prisma.question.update.mock.calls.every(([arg]: any) => !('alternatives' in arg.data))).toBe(true);
  });

  it('gabarito com resposta inválida não grava nada', async () => {
    prisma.examPaper.findUnique.mockResolvedValue({ id: 'paper-1', gabaritoJson: null, questions: [] });
    await expect(service.applyAnswerKey('admin', 'paper-1', { answers: { '1': 'Z' } })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.examPaper.update).not.toHaveBeenCalled();
  });

  it('mesclar arquiva a cópia apontando para a que fica', async () => {
    prisma.question.findFirst.mockImplementation(({ where }: any) => Promise.resolve({ id: where.id, status: 'PUBLISHED' }));
    await expect(service.merge('admin', 'q-2', { keepId: 'q-1' })).resolves.toEqual({ archived: 'q-2', kept: 'q-1' });
    expect(prisma.question.update).toHaveBeenCalledWith({ where: { id: 'q-2' }, data: { status: 'ARCHIVED', duplicateOfId: 'q-1' } });
    await expect(service.merge('admin', 'q-1', { keepId: 'q-1' })).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('figura sem recorte', () => {
  it('não publica com marcador [Figura N] no enunciado ou na alternativa', () => {
    expect(figureMarkerProblems({ stem: 'Veja [Figura 1]', alternatives: [{ text: '1' }, { text: '[Figura 2]' }] })).toEqual([
      'falta recortar a figura 1 do enunciado.',
      'falta recortar a figura 2 da alternativa B.',
    ]);
    expect(figureMarkerProblems({ stem: 'Veja ![g](asset:1)', alternatives: [{ text: '![a](asset:2)' }] })).toEqual([]);
    expect(figureMarkerProblems({ stem: 'Calcule', alternatives: [], answerData: { expected: 'Veja [Figura 1]' }, partLabel: 'b' })).toEqual([
      'Subitem b: falta recortar a figura 1 da resposta esperada.',
    ]);
  });
});
