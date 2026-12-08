import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ContributionStatus, QuestionScanStatus, QuestionSourceType, QuestionStatus, QuestionType } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryFileStore } from '../../storage/storage.service';
import { fakePng } from './capture.spec';
import { CaptureService, MAX_READ_ATTEMPTS } from './capture.service';
import { HIDE_AFTER_REPORTS, SolutionsService } from './solutions.service';

const ALUNO = '11111111-1111-4111-8111-111111111111';
const OUTRO = '22222222-2222-4222-8222-222222222222';
const PERSONAL = { [ALUNO]: 'ws-aluno', [OUTRO]: 'ws-outro' } as Record<string, string>;
const CAPTURE = '33333333-3333-4333-8333-333333333333';
const QUESTION = '44444444-4444-4444-8444-444444444444';

const reading = JSON.stringify({
  tipo: 'MULTIPLA_ESCOLHA',
  enunciado: 'Um carro percorre 120 km em 2 horas. Qual é a velocidade média?',
  alternativas: ['30', '60', '90', '120'].map((t, i) => ({ letra: 'ABCD'[i], texto: `${t} km/h` })),
  classificacao: { disciplina: 'Física', assunto: 'Cinemática', dificuldade: 'FACIL' },
  confianca: 0.92,
});

function capture(over: Record<string, unknown> = {}) {
  return {
    id: CAPTURE,
    userId: ALUNO,
    fileUrl: '',
    metaJson: { version: 2 },
    status: QuestionScanStatus.PENDING,
    attempts: 0,
    processingStartedAt: null,
    sourceJson: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    images: [] as any[],
    processing: null as any,
    ...over,
  };
}

function privateQuestion(over: Record<string, unknown> = {}) {
  return {
    id: QUESTION,
    workspaceId: 'ws-aluno',
    parentId: null,
    sourceId: `capture:${CAPTURE}`,
    type: QuestionType.MULTIPLE_CHOICE,
    status: QuestionStatus.DRAFT,
    stem: 'Um carro percorre 120 km em 2 horas. Qual é a velocidade média do carro?',
    subject: 'Física',
    subjectId: null,
    topic: 'Cinemática',
    topicId: null,
    difficulty: 'FACIL',
    explanation: null,
    answerData: null,
    year: null,
    examNumber: null,
    metadata: { capture: { captureId: CAPTURE, declaration: { kind: 'ENEM', year: 2023, originalNumber: 12 }, description: 'ENEM 2023', reading: null } },
    alternatives: ['30', '60', '90', '120'].map((t, i) => ({ text: `${t} km/h`, isCorrect: i === 1, explanation: null, position: i + 1 })),
    parts: [],
    assets: [],
    contributions: [] as any[],
    ...over,
  };
}

function setup() {
  let current = capture();
  let question: any = privateQuestion();
  const store = new MemoryFileStore();
  const storage = { put: vi.fn((k: string, b: Buffer, m: string) => store.put(k, b, m)), get: vi.fn((k: string) => store.get(k)), remove: vi.fn(async () => undefined) };
  const tx: any = {
    questionScanUpload: { updateMany: vi.fn(async () => ({ count: 1 })), update: vi.fn(async () => ({})) },
    questionScanProcessing: { upsert: vi.fn(async () => ({})), create: vi.fn(async () => ({ id: 'proc-1' })) },
    questionScanResult: { create: vi.fn(async () => ({})) },
    questionAsset: { createMany: vi.fn(async () => ({ count: 1 })) },
    question: {
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 0 })),
      findUniqueOrThrow: vi.fn(async () => ({ ...question, publishedAt: null })),
    },
    questionContribution: { create: vi.fn(async () => ({})) },
  };
  const prisma: any = {
    questionScanUpload: {
      // Isolamento: só devolve a captura do próprio dono.
      findFirst: vi.fn(async ({ where }: any) => (where.id === current.id && where.userId === current.userId ? current : null)),
      count: vi.fn(async () => 0),
      create: vi.fn(async () => current),
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async () => ({})),
      delete: vi.fn(async () => ({})),
    },
    questionScanImage: {
      create: vi.fn(async ({ data }: any) => {
        current.images.push(data);
        return data;
      }),
      findMany: vi.fn(async () => current.images),
    },
    question: {
      findFirst: vi.fn(async ({ where }: any) => (where.id === question.id && where.workspaceId === question.workspaceId ? question : null)),
      findMany: vi.fn(async () => []),
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 0 })),
      deleteMany: vi.fn(async () => ({ count: 1 })),
    },
    questionAsset: { createMany: vi.fn(async () => ({ count: 0 })), findMany: vi.fn(async () => []), deleteMany: vi.fn() },
    questionContribution: { findMany: vi.fn(async () => []), update: vi.fn(), deleteMany: vi.fn() },
    contentReport: { findFirst: vi.fn(async () => null), create: vi.fn(async () => ({ id: 'r1', status: 'OPEN' })) },
    $transaction: vi.fn(async (arg: any) => (typeof arg === 'function' ? arg(tx) : Promise.all(arg))),
  };
  const access: any = {
    getPersonalWorkspaceOrThrow: vi.fn(async (userId: string) => ({ id: PERSONAL[userId] })),
    getBankWorkspace: vi.fn(async () => ({ id: 'ws-banco' })),
  };
  const questions: any = { findById: vi.fn(async (_u: string, id: string) => ({ id })), findAccessible: vi.fn(async () => question) };
  const bank: any = { insertQuestion: vi.fn(async () => 'nova-questao'), updateInWorkspace: vi.fn(async () => undefined) };
  const limits: any = { allow: vi.fn(async () => true) };
  const ai: any = { generateStructured: vi.fn(async () => ({ text: reading, model: 'gemini:gemini-3.5-flash' })) };
  const planUsage: any = { consume: vi.fn(async () => ({ period: '2026-12-07' })), refund: vi.fn(async () => undefined) };
  const service = new CaptureService(prisma, access, storage as any, questions, bank, limits, ai, planUsage);
  return {
    service,
    prisma,
    tx,
    storage,
    store,
    ai,
    planUsage,
    bank,
    access,
    questions,
    set: (over: Record<string, unknown>) => (current = { ...current, ...over }),
    setQuestion: (over: Record<string, unknown>) => (question = { ...question, ...over }),
    get current() {
      return current;
    },
  };
}

const png = (w = 1200, h = 1600, seed = 7) => {
  const buffer = fakePng(w, h);
  buffer[100] = seed;
  return buffer.toString('base64');
};

describe('CaptureService — captura e envio', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it('outro aluno não vê, não envia foto e não processa a captura alheia', async () => {
    await expect(t.service.get(OUTRO, CAPTURE)).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.service.addImage(OUTRO, CAPTURE, { dataBase64: png() })).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.service.process(OUTRO, CAPTURE)).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.service.imageFile(OUTRO, CAPTURE, 'x')).rejects.toBeInstanceOf(NotFoundException);
    expect(t.storage.put).not.toHaveBeenCalled();
  });

  it('guarda a foto no armazenamento (não no banco), em pasta do aluno', async () => {
    await t.service.addImage(ALUNO, CAPTURE, { dataBase64: png(), mimeType: 'image/png' });
    const [key] = t.storage.put.mock.calls[0];
    expect(key).toMatch(new RegExp(`^captures/${ALUNO}/${CAPTURE}/[0-9a-f-]+\\.png$`));
    expect(t.prisma.questionScanImage.create).toHaveBeenCalledWith({ data: expect.objectContaining({ pageOrder: 1, storageKey: key, width: 1200, height: 1600 }) });
    expect(t.prisma.questionScanImage.create.mock.calls[0][0].data).not.toHaveProperty('data');
  });

  it('recusa envio inválido com mensagem clara', async () => {
    await expect(t.service.addImage(ALUNO, CAPTURE, { dataBase64: Buffer.from('não é imagem'.repeat(400)).toString('base64') })).rejects.toThrow(/JPG, PNG ou WEBP/);
    await expect(t.service.addImage(ALUNO, CAPTURE, { dataBase64: png(200, 200) })).rejects.toBeInstanceOf(BadRequestException);
    expect(t.storage.put).not.toHaveBeenCalled();
  });

  it('várias páginas ficam na ordem; a mesma foto duas vezes e a 7ª página são recusadas', async () => {
    for (let i = 1; i <= 6; i++) await t.service.addImage(ALUNO, CAPTURE, { dataBase64: png(1200, 1600, i) });
    expect(t.current.images.map((img: any) => img.pageOrder)).toEqual([1, 2, 3, 4, 5, 6]);
    await expect(t.service.addImage(ALUNO, CAPTURE, { dataBase64: png(1200, 1600, 9) })).rejects.toThrow(/até 6 páginas/);
    t.current.images.pop();
    t.current.images.forEach((img: any) => (img.sha256 = img.sha256));
    await expect(t.service.addImage(ALUNO, CAPTURE, { dataBase64: png(1200, 1600, 1) })).rejects.toThrow(/já foi adicionada/);
  });

  it('não aceita página nova enquanto reconhece', async () => {
    t.set({ status: QuestionScanStatus.PROCESSING });
    await expect(t.service.addImage(ALUNO, CAPTURE, { dataBase64: png() })).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('CaptureService — reconhecimento em segundo plano', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(async () => {
    t = setup();
    await t.service.addImage(ALUNO, CAPTURE, { dataBase64: png(1200, 1600, 1) });
    await t.service.addImage(ALUNO, CAPTURE, { dataBase64: png(1200, 1600, 2) });
    t.set({ status: QuestionScanStatus.UPLOADED });
  });

  it('sem fotos, não começa', async () => {
    t.set({ images: [] });
    await expect(t.service.process(ALUNO, CAPTURE)).rejects.toThrow(/ao menos uma foto/);
  });

  it('envia as páginas na ordem ao modelo de visão e grava a leitura validada', async () => {
    const readSpy = vi.spyOn(t.service, 'read');
    await t.service.process(ALUNO, CAPTURE);
    expect(t.planUsage.consume).toHaveBeenCalledTimes(1);
    await readSpy.mock.results[0].value;
    const call = t.ai.generateStructured.mock.calls[0][0];
    expect(call.images).toHaveLength(2);
    expect(call.images[0]).toMatch(/^data:image\/png;base64,/);
    expect(call.images[0]).toBe(`data:image/png;base64,${(await t.store.get(t.current.images[0].storageKey)).toString('base64')}`);
    expect(call.system).toMatch(/Nunca indique qual alternativa é a correta/);
    const saved = t.tx.questionScanProcessing.upsert.mock.calls[0][0].create;
    expect(saved).toMatchObject({ status: 'COMPLETED', model: 'gemini:gemini-3.5-flash', promptVersion: 'captura-v1' });
    expect(saved.contentJson).toMatchObject({ type: QuestionType.MULTIPLE_CHOICE, alternatives: expect.any(Array) });
    expect(t.tx.questionScanUpload.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: QuestionScanStatus.COMPLETED } }));
    expect(t.planUsage.refund).not.toHaveBeenCalled();
  });

  it('falha do provedor de IA: registra FAILED com mensagem simples e devolve o crédito', async () => {
    t.ai.generateStructured.mockRejectedValueOnce(new Error('503 upstream'));
    await t.service.read(CAPTURE, ALUNO, new Date(), '2026-12-07');
    const failed = t.tx.questionScanProcessing.upsert.mock.calls[0][0].create;
    expect(failed.status).toBe('FAILED');
    expect(failed.errorMessage).toMatch(/Tente de novo/);
    expect(failed.errorMessage).not.toMatch(/503/);
    expect(t.planUsage.refund).toHaveBeenCalledWith(ALUNO, 'LUMINIA_MESSAGE', '2026-12-07');
  });

  it('IA sem resposta e conteúdo ilegível viram falha explicada', async () => {
    t.ai.generateStructured.mockResolvedValueOnce(null);
    await t.service.read(CAPTURE, ALUNO, new Date(), null);
    expect(t.tx.questionScanProcessing.upsert.mock.calls[0][0].create.errorMessage).toMatch(/não está disponível/);
    t.ai.generateStructured.mockResolvedValueOnce({ text: JSON.stringify({ legivel: false, motivo: 'reflexo forte na folha' }), model: 'm' });
    await t.service.read(CAPTURE, ALUNO, new Date(), null);
    expect(t.tx.questionScanProcessing.upsert.mock.calls[1][0].create.errorMessage).toMatch(/reflexo forte/);
  });

  it('pedido repetido durante a leitura não cobra de novo', async () => {
    t.set({ status: QuestionScanStatus.PROCESSING, processingStartedAt: new Date() });
    await t.service.process(ALUNO, CAPTURE);
    expect(t.planUsage.consume).not.toHaveBeenCalled();
    expect(t.ai.generateStructured).not.toHaveBeenCalled();
  });

  it('outra requisição pegou a leitura primeiro: o crédito volta', async () => {
    t.prisma.questionScanUpload.updateMany.mockResolvedValueOnce({ count: 0 });
    await t.service.process(ALUNO, CAPTURE);
    expect(t.planUsage.refund).toHaveBeenCalledTimes(1);
    expect(t.ai.generateStructured).not.toHaveBeenCalled();
  });

  it(`no máximo ${MAX_READ_ATTEMPTS} leituras por captura`, async () => {
    t.set({ attempts: MAX_READ_ATTEMPTS, status: QuestionScanStatus.FAILED });
    await expect(t.service.process(ALUNO, CAPTURE)).rejects.toBeInstanceOf(HttpException);
    expect(t.planUsage.consume).not.toHaveBeenCalled();
  });
});

describe('CaptureService — acervo privado e publicação', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  const questionDto = {
    type: QuestionType.MULTIPLE_CHOICE,
    subject: 'Física',
    topic: 'Cinemática',
    difficulty: 'FACIL' as const,
    stem: 'Um carro percorre 120 km em 2 horas. Qual é a velocidade média?',
    alternatives: [
      { text: '30 km/h', isCorrect: false },
      { text: '60 km/h', isCorrect: false },
    ],
  };

  it('salva no acervo pessoal, sem selo oficial e com a foto original anexada', async () => {
    t.set({
      status: QuestionScanStatus.COMPLETED,
      images: [{ id: 'img-1', pageOrder: 1, storageKey: `captures/${ALUNO}/${CAPTURE}/img-1.png`, mimeType: 'image/png', sizeBytes: 5000 }],
      processing: { id: 'proc-1', contentJson: { confidence: 0.9, inferred: ['disciplina'] }, model: 'm', result: null },
    });
    t.bank.insertQuestion.mockResolvedValueOnce(QUESTION);
    const saved = await t.service.save(ALUNO, CAPTURE, { question: questionDto as any, source: { kind: 'VESTIBULAR', institution: 'FUVEST', year: 2023 } });
    expect(saved.publication.status).toBe('PRIVATE');
    const [, userId, workspaceId, , , options] = t.bank.insertQuestion.mock.calls[0];
    expect(userId).toBe(ALUNO);
    expect(workspaceId).toBe('ws-aluno');
    expect(options).toMatchObject({ status: QuestionStatus.DRAFT, sourceType: QuestionSourceType.IMPORTED, answerOptional: true, sourceId: `capture:${CAPTURE}` });
    expect(options.metadata.capture.description).toMatch(/declarada pelo aluno, não verificada/);
    expect(t.tx.questionAsset.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ kind: 'ORIGINAL_PAGE', storageKey: `captures/${ALUNO}/${CAPTURE}/img-1.png` })] });
    // Gabarito marcado? Só a alternativa B do mock está certa: o status é recalculado.
    expect(t.tx.question.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: QUESTION }, data: expect.objectContaining({ status: QuestionStatus.PUBLISHED }) }));
  });

  it('não salva duas vezes a mesma captura', async () => {
    t.set({ processing: { id: 'p', result: { questionId: 'ja-salva' } } });
    await expect(t.service.save(ALUNO, CAPTURE, { question: questionDto as any, source: { kind: 'UNKNOWN' } })).rejects.toBeInstanceOf(ConflictException);
  });

  it('questão privada não aparece para outro aluno', async () => {
    await expect(t.service.getPrivate(OUTRO, QUESTION)).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.service.requestPublication(OUTRO, QUESTION, {})).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.service.duplicates(OUTRO, QUESTION)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('bloqueia a publicação de livro, apostila ou origem desconhecida', async () => {
    t.setQuestion({ metadata: { capture: { captureId: CAPTURE, declaration: { kind: 'BOOK', details: 'Física Clássica' } } } });
    await expect(t.service.requestPublication(ALUNO, QUESTION, {})).rejects.toBeInstanceOf(UnprocessableEntityException);
    t.setQuestion({ metadata: { capture: { captureId: CAPTURE, declaration: { kind: 'AUTHORED', authorshipDeclared: true } } } });
    await expect(t.service.requestPublication(ALUNO, QUESTION, {})).rejects.toThrow(/autorize/);
    expect(t.bank.insertQuestion).not.toHaveBeenCalled();
  });

  it('acha a duplicata no banco e impede a cópia', async () => {
    const q = privateQuestion();
    t.prisma.question.findMany.mockResolvedValueOnce([
      { id: 'banco-1', stem: q.stem, status: QuestionStatus.PUBLISHED, year: 2023, examNumber: 12, exam: 'ENEM', sourceName: 'ENEM', alternatives: q.alternatives.map((a) => ({ text: a.text })), examRef: null },
    ]);
    await expect(t.service.requestPublication(ALUNO, QUESTION, { acknowledgeDuplicates: true })).rejects.toMatchObject({ response: expect.objectContaining({ code: 'DUPLICATE' }) });
    expect(t.bank.insertQuestion).not.toHaveBeenCalled();
  });

  it('parecida exige confirmação; em análise, o aluno não vê o conteúdo', async () => {
    t.prisma.question.findMany.mockResolvedValue([
      { id: 'banco-2', stem: 'Um carro percorre 150 km em 2 horas. Qual é a velocidade média do carro?', status: QuestionStatus.IN_REVIEW, year: null, examNumber: null, exam: '', sourceName: 'x', alternatives: [], examRef: null },
    ]);
    const error = await t.service.requestPublication(ALUNO, QUESTION, {}).catch((e) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect(error.response.code).toBe('POSSIBLE_DUPLICATES');
    expect(error.response.duplicates[0]).toMatchObject({ visible: false, id: null, excerpt: null });
  });

  it('pedido aceito: cópia em revisão no banco, como contribuição, e o original continua privado', async () => {
    await t.service.requestPublication(ALUNO, QUESTION, {});
    const [, userId, workspaceId, dto, , options] = t.bank.insertQuestion.mock.calls[0];
    expect(userId).toBe(ALUNO);
    expect(workspaceId).toBe('ws-banco');
    expect(dto.alternatives).toHaveLength(4);
    expect(options).toMatchObject({ status: QuestionStatus.IN_REVIEW, sourceType: QuestionSourceType.CONTRIBUTION, answerOptional: true });
    expect(options.license).toMatch(/direitos a conferir/);
    expect(t.tx.questionContribution.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: ALUNO, questionId: QUESTION, bankQuestionId: 'nova-questao', status: ContributionStatus.PENDING_REVIEW, rightsBasis: 'OFFICIAL_EXAM' }),
    });
  });

  it('não envia de novo o que já está em análise ou publicado', async () => {
    t.setQuestion({ contributions: [{ status: ContributionStatus.PENDING_REVIEW }] });
    await expect(t.service.requestPublication(ALUNO, QUESTION, {})).rejects.toThrow(/em análise/);
    t.setQuestion({ contributions: [{ status: ContributionStatus.APPROVED }] });
    await expect(t.service.requestPublication(ALUNO, QUESTION, {})).rejects.toThrow(/já foi publicada/);
  });

  it('sugestão de correção numa questão existente vira denúncia, uma por vez', async () => {
    await t.service.reportQuestion(ALUNO, 'banco-1', { reason: 'CORRECTION', details: 'A alternativa C está incompleta.' });
    expect(t.prisma.contentReport.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ questionId: 'banco-1', reason: 'CORRECTION' }) }));
    t.prisma.contentReport.findFirst.mockResolvedValueOnce({ id: 'r1' });
    await expect(t.service.reportQuestion(ALUNO, 'banco-1', { reason: 'CORRECTION' })).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('SolutionsService — resoluções colaborativas', () => {
  function solutions(questionVisible = true) {
    const solution = { id: 'sol-1', questionId: QUESTION, userId: OUTRO, content: 'Velocidade média = distância / tempo = 60 km/h.', method: null, status: 'PUBLISHED' };
    const row = { ...solution, whiteboard: null, helpfulCount: 0, reportCount: 0, editedAt: null, createdAt: new Date(), user: { profile: { firstName: 'Ana' } }, images: [], _count: { revisions: 0 } };
    const tx: any = {
      contentReport: { create: vi.fn(), findMany: vi.fn(async () => Array.from({ length: HIDE_AFTER_REPORTS }, (_, i) => ({ reporterId: `r${i}` }))) },
      questionSolution: { update: vi.fn(async () => row) },
      questionSolutionVote: { createMany: vi.fn(async () => ({ count: 1 })), deleteMany: vi.fn() },
      questionSolutionRevision: { create: vi.fn(), findMany: vi.fn(async () => []), deleteMany: vi.fn() },
    };
    const prisma: any = {
      questionSolution: {
        findFirst: vi.fn(async () => solution),
        findMany: vi.fn(async () => [row]),
        create: vi.fn(async ({ data }: any) => ({ ...row, ...data, userId: ALUNO })),
        findUniqueOrThrow: vi.fn(async () => row),
      },
      questionSolutionVote: { findMany: vi.fn(async () => []) },
      contentReport: { findFirst: vi.fn(async () => null) },
      whiteboardNote: { findUnique: vi.fn(async () => ({ scene: { elements: [{ id: 'e1', type: 'freedraw' }], appState: { viewBackgroundColor: '#fff', zoom: 2 }, files: { big: 'x' } } })) },
      $transaction: vi.fn(async (fn: any) => fn(tx)),
    };
    const questions: any = {
      findAccessible: vi.fn(async () => {
        if (!questionVisible) throw new NotFoundException('Questão não encontrada.');
        return { id: QUESTION, stem: 'x', alternatives: [] };
      }),
    };
    const notifications: any = { notify: vi.fn() };
    const service = new SolutionsService(prisma, questions, {} as any, { put: vi.fn(), remove: vi.fn() } as any, { allow: vi.fn(async () => true) } as any, undefined, undefined, notifications);
    return { service, prisma, tx, notifications };
  }

  it('publica na hora, como contribuição de estudante, com cópia do quadro branco', async () => {
    const t = solutions();
    const created = await t.service.create(ALUNO, QUESTION, { content: 'Divido 120 km por 2 h e obtenho $v = 60$ km/h.', method: 'Fórmula', includeWhiteboard: true });
    const data = t.prisma.questionSolution.create.mock.calls[0][0].data;
    expect(data.whiteboard).toEqual({ elements: [{ id: 'e1', type: 'freedraw' }], appState: { viewBackgroundColor: '#fff' } });
    expect(created).toMatchObject({ kind: 'STUDENT_CONTRIBUTION', author: 'Ana', mine: true });
  });

  it('a lista avisa que a LUMINA não certifica a resolução', async () => {
    const result = await solutions().service.list(ALUNO, QUESTION);
    expect(result.disclaimer).toMatch(/não confere nem certifica/);
    expect(result.solutions[0]).toMatchObject({ author: 'Ana', mine: false });
  });

  it('em questão privada de outro aluno, não lista nem publica', async () => {
    const t = solutions(false);
    await expect(t.service.list(ALUNO, QUESTION)).rejects.toBeInstanceOf(NotFoundException);
    await expect(t.service.create(ALUNO, QUESTION, { content: 'Resolução com texto suficiente aqui.' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it(`${HIDE_AFTER_REPORTS} denúncias de pessoas diferentes ocultam a resolução e avisam o autor`, async () => {
    const t = solutions();
    const result = await t.service.report(ALUNO, QUESTION, 'sol-1', { reason: 'INCORRECT', details: 'Conta errada no passo 2.' });
    expect(result).toEqual({ reported: true, hidden: true });
    expect(t.tx.questionSolution.update).toHaveBeenCalledWith({ where: { id: 'sol-1' }, data: { reportCount: HIDE_AFTER_REPORTS, status: 'HIDDEN' } });
    expect(t.notifications.notify).toHaveBeenCalledWith([OUTRO], expect.objectContaining({ kind: 'SOLUTION_HIDDEN' }));
  });

  it('só o autor edita (com histórico); ninguém avalia a própria resolução', async () => {
    const t = solutions();
    await expect(t.service.update(ALUNO, QUESTION, 'sol-1', { content: 'Outro texto com tamanho suficiente.' })).rejects.toBeInstanceOf(ForbiddenException);
    t.prisma.questionSolution.findFirst.mockResolvedValue({ id: 'sol-1', questionId: QUESTION, userId: ALUNO, content: 'versão 1 do texto da resolução', method: null, status: 'PUBLISHED' });
    await t.service.update(ALUNO, QUESTION, 'sol-1', { content: 'versão 2 do texto da resolução' });
    expect(t.tx.questionSolutionRevision.create).toHaveBeenCalledWith({ data: { solutionId: 'sol-1', content: 'versão 1 do texto da resolução', method: null } });
    await expect(t.service.vote(ALUNO, QUESTION, 'sol-1', true)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('voto conta uma vez por aluno', async () => {
    const t = solutions();
    await t.service.vote(ALUNO, QUESTION, 'sol-1', true);
    expect(t.tx.questionSolution.update).toHaveBeenCalledWith({ where: { id: 'sol-1' }, data: { helpfulCount: { increment: 1 } } });
    t.tx.questionSolutionVote.createMany.mockResolvedValueOnce({ count: 0 });
    t.tx.questionSolution.update.mockClear();
    await t.service.vote(ALUNO, QUESTION, 'sol-1', true);
    expect(t.tx.questionSolution.update).not.toHaveBeenCalled();
  });
});
