import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { QuestionDifficulty } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QuestionsService } from './questions.service';
import { StudyGuideHintProvider } from './hints/study-guide-hint.provider';
import { QuestionHintsService } from './hints/question-hints.service';

describe('QuestionsService', () => {
  let service: QuestionsService;
  let prisma: any;
  let questionsRepository: any;
  let questionAttemptsRepository: any;
  let questionAccessService: any;
  let questionProgressRepository: any;
  let subjectsRepository: any;
  let examsRepository: any;
  let textSearchRepository: any;
  let hintProvider: StudyGuideHintProvider;
  let errorNotebookService: any;
  let topicMasteryService: any;

  const baseWorkspace = { id: 'ws-1', name: 'Workspace de Maria', type: 'PERSONAL' };
  const baseQuestion = {
    id: 'question-1',
    workspaceId: 'ws-1',
    sourceType: 'OFFICIAL',
    type: 'MULTIPLE_CHOICE',
    status: 'PUBLISHED',
    answerStatus: 'UNVERIFIED',
    answerData: null,
    parentId: null,
    partLabel: null,
    sourceName: 'Lumina',
    sourceId: null,
    subject: 'Matemática',
    topic: 'Funções exponenciais',
    subjectId: 'subject-1',
    topicId: 'topic-1',
    examId: 'exam-1',
    difficulty: QuestionDifficulty.MEDIA,
    exam: 'ENEM',
    year: 2023,
    examNumber: 47,
    stem: 'Considere a função f(x) = 2^x. O valor de f(3) é igual a:',
    explanation: null,
    imageUrl: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const alternatives = [
    { id: 'alt-1', questionId: 'question-1', text: '4', position: 1, isCorrect: false },
    { id: 'alt-2', questionId: 'question-1', text: '6', position: 2, isCorrect: false },
    { id: 'alt-3', questionId: 'question-1', text: '8', position: 3, isCorrect: true },
    { id: 'alt-4', questionId: 'question-1', text: '10', position: 4, isCorrect: false },
  ];

  beforeEach(() => {
    prisma = { $transaction: vi.fn((cb: any) => cb(prisma)), teacherProfile: { findUnique: vi.fn().mockResolvedValue(null) } };
    questionsRepository = {
      findById: vi.fn(),
      create: vi.fn(),
      updateFields: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
      deleteAlternatives: vi.fn(),
      createAlternatives: vi.fn(),
    };
    questionAttemptsRepository = {
      create: vi.fn().mockResolvedValue({ id: 'tentativa-1' }),
      countsByQuestionIds: vi.fn().mockResolvedValue(new Map()),
      findLatestForUser: vi.fn().mockResolvedValue(null),
    };
    questionAccessService = {
      getPersonalWorkspaceOrThrow: vi.fn().mockResolvedValue(baseWorkspace),
      getPersonalWorkspace: vi.fn().mockResolvedValue(baseWorkspace),
      getBankWorkspace: vi.fn().mockResolvedValue(null),
      isBankWorkspace: vi.fn().mockResolvedValue(false),
      hasManagePermission: vi.fn().mockResolvedValue(false),
      assertCanUse: vi.fn(async (_userId: string, workspaceId: string) => {
        if (workspaceId !== 'ws-1') throw new NotFoundException('Questão não encontrada.');
      }),
      assertCanManage: vi.fn().mockResolvedValue(undefined),
    };
    questionProgressRepository = {
      recordAttempt: vi.fn().mockResolvedValue({}),
      find: vi.fn().mockResolvedValue(null),
      setFavorite: vi.fn().mockResolvedValue({}),
      setMarkedForReview: vi.fn().mockResolvedValue({}),
      findManyForQuestions: vi.fn().mockResolvedValue([]),
    };
    subjectsRepository = {
      findById: vi.fn(),
      upsertByName: vi.fn(),
      findTopicById: vi.fn(),
      upsertTopic: vi.fn(),
    };
    examsRepository = {
      findById: vi.fn(),
      findOrCreate: vi.fn(),
    };
    textSearchRepository = {
      findIdsMatching: vi.fn().mockResolvedValue([]),
    };
    hintProvider = new StudyGuideHintProvider();
    errorNotebookService = {
      registerAttempt: vi.fn().mockResolvedValue(null),
      toEntryDto: vi.fn(),
    };
    topicMasteryService = {
      registerAttempt: vi.fn().mockResolvedValue(undefined),
      listForUser: vi.fn().mockResolvedValue([]),
    };

    service = new QuestionsService(
      prisma,
      questionsRepository,
      questionAttemptsRepository,
      questionAccessService,
      questionProgressRepository,
      subjectsRepository,
      examsRepository,
      textSearchRepository,
      hintProvider,
      new QuestionHintsService(hintProvider),
      errorNotebookService,
      topicMasteryService,
    );
  });

  const createDto = {
    subject: 'Matemática',
    topic: 'Funções exponenciais',
    difficulty: QuestionDifficulty.MEDIA,
    exam: 'ENEM',
    year: 2023,
    examNumber: 47,
    stem: 'Considere a função f(x) = 2^x. O valor de f(3) é igual a:',
    alternatives: [
      { text: '4', isCorrect: false },
      { text: '6', isCorrect: false },
      { text: '8', isCorrect: true },
      { text: '10', isCorrect: false },
    ],
  };

  function mockClassification() {
    subjectsRepository.upsertByName.mockResolvedValue({ id: 'subject-1', name: 'Matemática' });
    subjectsRepository.upsertTopic.mockResolvedValue({
      id: 'topic-1',
      subjectId: 'subject-1',
      name: 'Funções exponenciais',
    });
    examsRepository.findOrCreate.mockResolvedValue({ id: 'exam-1', name: 'ENEM' });
  }

  describe('create', () => {
    it('limita a matéria de professor e identifica conteúdo autoral', async () => {
      mockClassification();
      prisma.teacherProfile.findUnique.mockResolvedValue({ subject: 'Física' });
      await expect(service.create('user-1', createDto)).rejects.toBeInstanceOf(BadRequestException);
      expect(questionsRepository.create).not.toHaveBeenCalled();
      prisma.teacherProfile.findUnique.mockResolvedValue({ subject: 'Matemática' });
      questionsRepository.create.mockResolvedValue({ ...baseQuestion, alternatives });
      await service.create('user-1', createDto);
      expect(questionsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ sourceType: 'PARTNER', sourceName: 'Professor da Lumina', subject: 'Matemática' }));
    });
    it('cria a questão com alternativas normalizadas e retorna a visão de autor', async () => {
      mockClassification();
      questionsRepository.create.mockImplementation(
        async ({ workspaceId, alternatives: alts }: any) => ({
          ...baseQuestion,
          workspaceId,
          alternatives: alts.map((a: any, i: number) => ({ id: `alt-${i + 1}`, ...a })),
        }),
      );

      const result = await service.create('user-1', createDto);

      expect(questionAccessService.getPersonalWorkspaceOrThrow).toHaveBeenCalledWith('user-1');
      expect(questionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws-1',
          subjectId: 'subject-1',
          topicId: 'topic-1',
          examId: 'exam-1',
          exam: 'ENEM',
          alternatives: [
            { text: '4', position: 1, isCorrect: false, explanation: null },
            { text: '6', position: 2, isCorrect: false, explanation: null },
            { text: '8', position: 3, isCorrect: true, explanation: null },
            { text: '10', position: 4, isCorrect: false, explanation: null },
          ],
        }),
      );
      // Visão de autor expõe isCorrect.
      expect(result.alternatives[2].isCorrect).toBe(true);
    });

    it('lança BadRequestException quando nenhuma alternativa é marcada como correta', async () => {
      mockClassification();

      await expect(
        service.create('user-1', {
          ...createDto,
          alternatives: createDto.alternatives.map((a) => ({ ...a, isCorrect: false })),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(questionsRepository.create).not.toHaveBeenCalled();
    });

    it('lança BadRequestException quando mais de uma alternativa é marcada como correta', async () => {
      mockClassification();

      await expect(
        service.create('user-1', {
          ...createDto,
          alternatives: createDto.alternatives.map((a, i) => ({ ...a, isCorrect: i < 2 })),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('lança NotFoundException quando o usuário não tem workspace pessoal', async () => {
      questionAccessService.getPersonalWorkspaceOrThrow.mockRejectedValue(
        new NotFoundException('Workspace pessoal não encontrado para este usuário.'),
      );

      await expect(service.create('user-1', createDto)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('cria no workspace informado quando o usuário tem permissão de gerenciamento', async () => {
      mockClassification();
      questionAccessService.assertCanManage.mockResolvedValue(undefined);
      questionsRepository.create.mockImplementation(
        async ({ workspaceId, alternatives: alts }: any) => ({
          ...baseQuestion,
          workspaceId,
          alternatives: alts.map((a: any, i: number) => ({ id: `alt-${i + 1}`, ...a })),
        }),
      );

      const result = await service.create('user-1', {
        ...createDto,
        workspaceId: 'ws-banco',
      });

      expect(questionAccessService.assertCanManage).toHaveBeenCalledWith('user-1', 'ws-banco');
      expect(questionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ workspaceId: 'ws-banco' }),
      );
      expect(result.canManage).toBe(true);
    });

    it('lança ForbiddenException ao tentar criar no banco sem permissão de gerenciamento', async () => {
      questionAccessService.assertCanManage.mockRejectedValue(
        new ForbiddenException('Você não tem permissão para gerenciar questões do banco de questões.'),
      );

      await expect(
        service.create('user-1', { ...createDto, workspaceId: 'ws-banco' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(questionsRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('aplica filtros combinados e paginação sobre o workspace pessoal + banco, mascarando a correta', async () => {
      questionsRepository.count.mockResolvedValue(1);
      questionsRepository.findMany.mockResolvedValue([{ ...baseQuestion, alternatives }]);

      const result = await service.findAll('user-1', {
        subject: 'matemática',
        difficulty: QuestionDifficulty.MEDIA,
        exam: 'ENEM',
        page: 1,
        limit: 20,
      });

      expect(questionAccessService.getPersonalWorkspace).toHaveBeenCalledWith('user-1');
      expect(questionAccessService.getBankWorkspace).toHaveBeenCalled();
      expect(questionsRepository.count).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: { in: ['ws-1'] },
          subject: { contains: 'matemática', mode: 'insensitive' },
          difficulty: QuestionDifficulty.MEDIA,
          exam: { contains: 'ENEM', mode: 'insensitive' },
        }),
      );
      expect(result.total).toBe(1);
      expect(result.totalPages).toBe(1);
      // Visão pública nunca expõe isCorrect.
      expect(result.items[0].alternatives[2].isCorrect).toBeUndefined();
      // Questão do workspace pessoal: o usuário pode gerenciar.
      expect(result.items[0].canManage).toBe(true);
      // Sem banco semeados, o usuário não gerencia o banco.
      expect(result.canManageBank).toBe(false);
    });

    it('aceita várias opções por filtro e junta com o filtro de uma opção só', async () => {
      questionsRepository.count.mockResolvedValue(0);
      questionsRepository.findMany.mockResolvedValue([]);

      await service.findAll('user-1', {
        subjectId: 's-1',
        subjectIds: ['s-1', 's-2'],
        difficulties: [QuestionDifficulty.FACIL, QuestionDifficulty.DIFICIL],
        exams: ['ENEM', 'FUVEST'],
        years: [2024, 2027],
        page: 1,
        limit: 20,
      });

      const where = questionsRepository.count.mock.calls[0][0];
      expect(where.subjectId).toEqual({ in: ['s-1', 's-2'] });
      expect(where.difficulty).toEqual({ in: [QuestionDifficulty.FACIL, QuestionDifficulty.DIFICIL] });
      expect(where.year).toEqual({ in: [2024, 2027] });
      expect(where.exam).toBeUndefined();
      expect(where.AND).toContainEqual({ OR: [{ exam: { contains: 'ENEM', mode: 'insensitive' } }, { exam: { contains: 'FUVEST', mode: 'insensitive' } }] });
    });

    it('marca canManage=false para questões do banco central quando o usuário não é admin', async () => {
      questionAccessService.getPersonalWorkspace.mockResolvedValue(baseWorkspace);
      questionAccessService.getBankWorkspace.mockResolvedValue({ id: 'ws-banco', type: 'INSTITUTION' });
      questionAccessService.hasManagePermission.mockResolvedValue(false);
      questionsRepository.count.mockResolvedValue(1);
      questionsRepository.findMany.mockResolvedValue([
        { ...baseQuestion, id: 'question-banco', workspaceId: 'ws-banco', alternatives },
      ]);

      const result = await service.findAll('user-1', { page: 1, limit: 20 });

      expect(questionsRepository.count).toHaveBeenCalledWith(
        expect.objectContaining({ workspaceId: { in: ['ws-1', 'ws-banco'] } }),
      );
      expect(questionAccessService.hasManagePermission).toHaveBeenCalledWith('user-1', 'ws-banco');
      expect(result.items[0].canManage).toBe(false);
      expect(result.canManageBank).toBe(false);
    });

    it('marca canManage=true para questões do banco central quando o usuário é admin', async () => {
      questionAccessService.getPersonalWorkspace.mockResolvedValue(baseWorkspace);
      questionAccessService.getBankWorkspace.mockResolvedValue({ id: 'ws-banco', type: 'INSTITUTION' });
      questionAccessService.hasManagePermission.mockResolvedValue(true);
      questionsRepository.count.mockResolvedValue(1);
      questionsRepository.findMany.mockResolvedValue([
        { ...baseQuestion, id: 'question-banco', workspaceId: 'ws-banco', alternatives },
      ]);

      const result = await service.findAll('user-1', { page: 1, limit: 20 });

      expect(result.items[0].canManage).toBe(true);
      expect(result.canManageBank).toBe(true);
    });
  });

  describe('getImportWorkspace', () => {
    it('usa o workspace pessoal como destino padrão', async () => {
      await expect(service.getImportWorkspace('user-1')).resolves.toEqual(baseWorkspace);
    });

    it('exige permissão de gerenciamento antes de importar no banco central', async () => {
      const bank = { id: 'ws-banco', name: 'Banco Lumina', type: 'INSTITUTION' };
      questionAccessService.getBankWorkspace.mockResolvedValue(bank);

      await expect(service.getImportWorkspace('user-1', 'BANK')).resolves.toEqual(bank);
      expect(questionAccessService.assertCanManage).toHaveBeenCalledWith('user-1', 'ws-banco');
    });
  });

  describe('findById', () => {
    it('retorna visão pública (sem isCorrect) por padrão', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      const result = await service.findById('user-1', 'question-1', false);

      expect(result.alternatives[2].isCorrect).toBeUndefined();
      // Questão do workspace pessoal: o usuário pode gerenciar.
      expect(result.canManage).toBe(true);
    });

    it('retorna visão de autor (com isCorrect) quando includeAnswer=true', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      const result = await service.findById('user-1', 'question-1', true);

      expect(questionAccessService.assertCanManage).toHaveBeenCalledWith('user-1', 'ws-1');
      expect(result.alternatives[2].isCorrect).toBe(true);
    });

    it('lança ForbiddenException quando includeAnswer=true e o usuário não pode gerenciar', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionAccessService.assertCanManage.mockRejectedValue(
        new ForbiddenException('Você não tem permissão para gerenciar questões do banco de questões.'),
      );

      await expect(service.findById('user-1', 'question-1', true)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('lança NotFoundException quando a questão não existe', async () => {
      questionsRepository.findById.mockResolvedValue(null);

      await expect(service.findById('user-1', 'question-1', false)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('lança NotFoundException quando a questão pertence a outro workspace', async () => {
      questionsRepository.findById.mockResolvedValue({
        ...baseQuestion,
        workspaceId: 'outro-workspace',
      });

      await expect(service.findById('user-1', 'question-1', false)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('atualiza campos e substitui alternativas na mesma transação quando enviadas', async () => {
      subjectsRepository.upsertByName.mockResolvedValue({ id: 'subject-2', name: 'Matemática II' });
      questionsRepository.findById
        .mockResolvedValueOnce({ ...baseQuestion, alternatives })
        .mockResolvedValueOnce({
          ...baseQuestion,
          subject: 'Matemática II',
          alternatives: [
            { id: 'new-1', text: '4', position: 1, isCorrect: false },
            { id: 'new-2', text: '9', position: 2, isCorrect: true },
          ],
        });

      const result = await service.update('user-1', 'question-1', {
        subject: 'Matemática II',
        alternatives: [
          { text: '4', isCorrect: false },
          { text: '9', isCorrect: true },
        ],
      });

      expect(prisma.$transaction).toHaveBeenCalledOnce();
      expect(questionsRepository.deleteAlternatives).toHaveBeenCalledWith('question-1', prisma);
      expect(questionsRepository.createAlternatives).toHaveBeenCalledWith(
        'question-1',
        [
          { text: '4', position: 1, isCorrect: false, explanation: null },
          { text: '9', position: 2, isCorrect: true, explanation: null },
        ],
        prisma,
      );
      expect(result.subject).toBe('Matemática II');
    });

    it('não abre transação quando não há novas alternativas', async () => {
      subjectsRepository.upsertByName.mockResolvedValue({ id: 'subject-2', name: 'Matemática II' });
      questionsRepository.findById
        .mockResolvedValueOnce({ ...baseQuestion, alternatives })
        .mockResolvedValueOnce({ ...baseQuestion, subject: 'Matemática II', alternatives });
      questionsRepository.updateFields.mockResolvedValue({ ...baseQuestion, alternatives });

      await service.update('user-1', 'question-1', { subject: 'Matemática II' });

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(questionsRepository.updateFields).toHaveBeenCalledWith(
        'question-1',
        expect.objectContaining({ subject: 'Matemática II' }),
      );
    });
  });

  describe('remove', () => {
    it('exclui a questão quando o usuário é o dono', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      await service.remove('user-1', 'question-1');

      expect(questionsRepository.delete).toHaveBeenCalledWith('question-1');
    });

    it('lança NotFoundException quando a questão não pertence ao usuário', async () => {
      questionsRepository.findById.mockResolvedValue({
        ...baseQuestion,
        workspaceId: 'outro-workspace',
      });

      await expect(service.remove('user-1', 'question-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(questionsRepository.delete).not.toHaveBeenCalled();
    });
  });

  describe('answer', () => {
    it('registra a tentativa e retorna acerto quando a posição escolhida é a correta', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      const result = await service.answer('user-1', 'question-1', { selectedPosition: 3 });

      expect(result).toEqual({
        attemptId: 'tentativa-1',
        type: 'MULTIPLE_CHOICE',
        isCorrect: true,
        score: 1,
        selectedPosition: 3,
        correctPosition: 3,
        // nenhuma alternativa tem explicação escrita pelo autor neste caso
        explanations: [],
        stats: null,
        enemStats: null,
        // questão que não está no caderno: nada a mostrar aqui
        errorNotebook: null,
      });
      expect(questionAttemptsRepository.create).toHaveBeenCalledWith(
        {
          questionId: 'question-1',
          workspaceId: 'ws-1',
          userId: 'user-1',
          selectedPosition: 3,
          isCorrect: true,
          timeSpent: null,
          score: 1,
        },
        prisma,
      );
      expect(questionProgressRepository.recordAttempt).toHaveBeenCalledWith(
        'user-1',
        'question-1',
        true,
        prisma,
      );
    });

    it('questão do ENEM volta com os dados do Inep; se a busca falhar, a resposta sai do mesmo jeito', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, exam: 'ENEM', alternatives });
      // Questão 7 do caderno azul de 2025: gabarito C, a mesma posição correta daqui.
      const findMany = vi.fn().mockResolvedValue([{ number: 7, paper: { year: 2025, edition: '1º dia · Caderno 1 · Azul' } }]);
      prisma.examPaperQuestion = { findMany };
      const result = await service.answer('user-1', 'question-1', { selectedPosition: 3 });
      expect(findMany.mock.calls[0][0].where).toEqual({ questionId: 'question-1' });
      expect(result.enemStats).toMatchObject({ year: 2025 });

      findMany.mockRejectedValue(new Error('banco fora'));
      expect(await service.answer('user-1', 'question-1', { selectedPosition: 3 })).toMatchObject({ isCorrect: true, enemStats: null });
    });

    it('a tentativa também é registrada no caderno de erros, na mesma transação', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      const entrada = { id: 'entry-1', questionId: 'question-1', status: 'ABERTA' };
      errorNotebookService.registerAttempt.mockResolvedValue(entrada);
      errorNotebookService.toEntryDto.mockReturnValue({ questionId: 'question-1' });

      const result = await service.answer('user-1', 'question-1', { selectedPosition: 1 });

      expect(errorNotebookService.registerAttempt).toHaveBeenCalledWith(
        'user-1',
        'question-1',
        false,
        prisma,
      );
      // A interface recebe o estado novo do caderno na mesma resposta, sem
      // precisar chamar o caderno de novo.
      expect(result.errorNotebook).toEqual({ questionId: 'question-1' });
    });

    it('remove a marcação manual quando a questão é dominada no caderno', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      errorNotebookService.registerAttempt.mockResolvedValue({
        id: 'entry-1',
        questionId: 'question-1',
        status: 'DOMINADA',
      });
      errorNotebookService.toEntryDto.mockReturnValue({ questionId: 'question-1' });

      await service.answer('user-1', 'question-1', { selectedPosition: 3 });

      // Sem isso, a questão reapareceria na fila manual depois de já ter sido
      // revisada e dominada no caderno.
      expect(questionProgressRepository.setMarkedForReview).toHaveBeenCalledWith(
        'user-1',
        'question-1',
        false,
        prisma,
      );
    });

    it('retorna erro quando a posição escolhida não é a correta', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      const result = await service.answer('user-1', 'question-1', { selectedPosition: 1 });

      expect(result.isCorrect).toBe(false);
      expect(result.correctPosition).toBe(3);
      expect(questionAttemptsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ selectedPosition: 1, isCorrect: false, timeSpent: null }),
        prisma,
      );
    });

    it('lança BadRequestException para posição inexistente na questão', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      await expect(
        service.answer('user-1', 'question-1', { selectedPosition: 9 }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(questionAttemptsRepository.create).not.toHaveBeenCalled();
    });

    it('lança NotFoundException quando a questão não existe', async () => {
      questionsRepository.findById.mockResolvedValue(null);

      await expect(
        service.answer('user-1', 'question-1', { selectedPosition: 1 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('toggleFavorite', () => {
    it('marca como favorito quando não estava favoritado', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionProgressRepository.find.mockResolvedValue(null);

      const result = await service.toggleFavorite('user-1', 'question-1', true);

      expect(questionProgressRepository.setFavorite).toHaveBeenCalledWith(
        'user-1',
        'question-1',
        true,
      );
      expect(result).toEqual({ isFavorite: true });
    });

    it('alterna o estado quando nenhuma preferência é informada', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionProgressRepository.find.mockResolvedValue({ isFavorite: false });

      const result = await service.toggleFavorite('user-1', 'question-1');

      expect(questionProgressRepository.setFavorite).toHaveBeenCalledWith(
        'user-1',
        'question-1',
        true,
      );
      expect(result).toEqual({ isFavorite: true });
    });
  });

  describe('marcar para revisar', () => {
    it('marca a questão para revisar sem mexer no favorito', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionProgressRepository.find.mockResolvedValue({ isFavorite: true, markedForReview: false });

      const result = await service.toggleMarkedForReview('user-1', 'question-1', true);

      expect(questionProgressRepository.setMarkedForReview).toHaveBeenCalledWith(
        'user-1',
        'question-1',
        true,
      );
      expect(questionProgressRepository.setFavorite).not.toHaveBeenCalled();
      expect(result).toEqual({ markedForReview: true });
    });

    it('alterna o estado quando nenhuma preferência é informada', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionProgressRepository.find.mockResolvedValue({ markedForReview: true });

      const result = await service.toggleMarkedForReview('user-1', 'question-1');

      expect(questionProgressRepository.setMarkedForReview).toHaveBeenCalledWith(
        'user-1',
        'question-1',
        false,
      );
      expect(result).toEqual({ markedForReview: false });
    });

    it('recusa marcar questão de workspace inacessível', async () => {
      questionsRepository.findById.mockResolvedValue(null);

      await expect(
        service.toggleMarkedForReview('user-1', 'question-1', true),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(questionProgressRepository.setMarkedForReview).not.toHaveBeenCalled();
    });
  });

  describe('dica de questão', () => {
    it('entrega a dica sem gravar tentativa (dica não é resposta)', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      const result = await service.hint('user-1', 'question-1', 2);

      expect(result.level).toBe(2);
      expect(result.provider).toBe('rules');
      expect(result.hint).toMatch(/enunciado/i);
      expect(questionAttemptsRepository.create).not.toHaveBeenCalled();
      expect(questionProgressRepository.recordAttempt).not.toHaveBeenCalled();
    });

    it('nunca revela a alternativa correta', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      for (const level of [1, 2, 3]) {
        const { hint } = await service.hint('user-1', 'question-1', level);
        expect(hint).not.toMatch(/\b8\b/);
      }
    });

    it('recusa dica de questão inacessível', async () => {
      questionsRepository.findById.mockResolvedValue(null);

      await expect(service.hint('user-1', 'question-1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('contexto para a LuminIA', () => {
    it('não revela o gabarito antes de o aluno responder', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionAttemptsRepository.findLatestForUser.mockResolvedValue(null);

      const context = await service.tutorContext('user-1', 'question-1');

      expect(context).toContain(baseQuestion.stem);
      expect(context).toContain('ainda não respondeu');
      expect(context).not.toContain('(correta)');
      expect(context).not.toContain('Alternativa correta:');
      expect(questionAttemptsRepository.findLatestForUser).toHaveBeenCalledWith(
        'user-1',
        'question-1',
      );
    });

    it('inclui a alternativa marcada e o gabarito depois da tentativa', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionAttemptsRepository.findLatestForUser.mockResolvedValue({
        selectedPosition: 1,
        isCorrect: false,
      });

      const context = await service.tutorContext('user-1', 'question-1');

      expect(context).toContain('Alternativa correta: C) 8');
      expect(context).toContain('Alternativa marcada pelo aluno: A) 4');
      expect(context).toContain('Resultado: errou');
      expect(context).toContain('tropeçou');
    });

    it('devolve null para questão inacessível, sem quebrar a conversa', async () => {
      questionsRepository.findById.mockResolvedValue(null);

      await expect(service.tutorContext('user-1', 'question-1')).resolves.toBeNull();
    });
  });

  describe('explicação de cada alternativa errada', () => {
    const comExplicacoes = [
      { id: 'alt-1', questionId: 'question-1', text: '4', position: 1, isCorrect: false, explanation: '2^2 dá 4, não 2^3.' },
      { id: 'alt-2', questionId: 'question-1', text: '6', position: 2, isCorrect: false, explanation: null },
      { id: 'alt-3', questionId: 'question-1', text: '8', position: 3, isCorrect: true, explanation: '2^3 = 8.' },
    ];

    it('devolve as explicações escritas pelo autor junto com o resultado da tentativa', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives: comExplicacoes });

      const result = await service.answer('user-1', 'question-1', { selectedPosition: 1 });

      expect(result.explanations).toEqual([
        {
          position: 1,
          text: '4',
          isCorrect: false,
          selected: true,
          explanation: '2^2 dá 4, não 2^3.',
        },
        {
          position: 3,
          text: '8',
          isCorrect: true,
          selected: false,
          explanation: '2^3 = 8.',
        },
      ]);
    });

    it('devolve lista vazia quando a questão não explica as alternativas', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      const result = await service.answer('user-1', 'question-1', { selectedPosition: 3 });

      expect(result.explanations).toEqual([]);
    });

    it('a visão de responder nunca carrega a explicação da alternativa', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives: comExplicacoes });

      const result = await service.findById('user-1', 'question-1', false);

      expect(result.alternatives.every((alternative) => alternative.explanation === undefined)).toBe(
        true,
      );
    });

    it('a visão de autor carrega a explicação de cada alternativa para edição', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives: comExplicacoes });

      const result = await service.findById('user-1', 'question-1', true);

      expect(result.alternatives[0].explanation).toBe('2^2 dá 4, não 2^3.');
    });
  });

  describe('progresso do aluno na listagem', () => {
    it('leva o estado de cada questão da página (marcada para revisar, respostas)', async () => {
      questionsRepository.count.mockResolvedValue(1);
      questionsRepository.findMany.mockResolvedValue([{ ...baseQuestion, alternatives }]);
      questionProgressRepository.findManyForQuestions.mockResolvedValue([
        {
          questionId: 'question-1',
          attempts: 3,
          correctAttempts: 1,
          incorrectAttempts: 2,
          lastAttemptAt: new Date('2026-09-20T12:00:00Z'),
          isFavorite: true,
          markedForReview: true,
        },
      ]);

      const result = await service.findAll('user-1', { page: 1, limit: 20 });

      expect(questionProgressRepository.findManyForQuestions).toHaveBeenCalledWith('user-1', [
        'question-1',
      ]);
      expect(result.items[0].progress).toEqual({
        attempts: 3,
        correctAttempts: 1,
        incorrectAttempts: 2,
        lastAttemptAt: new Date('2026-09-20T12:00:00Z'),
        isFavorite: true,
        markedForReview: true,
      });
    });

    it('devolve progress null para questão com a qual o aluno ainda não interagiu', async () => {
      questionsRepository.count.mockResolvedValue(1);
      questionsRepository.findMany.mockResolvedValue([{ ...baseQuestion, alternatives }]);

      const result = await service.findAll('user-1', { page: 1, limit: 20 });

      expect(result.items[0].progress).toBeNull();
    });
  });

  describe('estatísticas de acerto por questão', () => {
    it('inclui as estatísticas agregadas na listagem quando há tentativas', async () => {
      questionsRepository.count.mockResolvedValue(1);
      questionsRepository.findMany.mockResolvedValue([{ ...baseQuestion, alternatives }]);
      questionAttemptsRepository.countsByQuestionIds.mockResolvedValue(
        new Map([['question-1', { attempts: 4, correct: 3 }]]),
      );

      const result = await service.findAll('user-1', { page: 1, limit: 20 });

      expect(questionAttemptsRepository.countsByQuestionIds).toHaveBeenCalledWith(['question-1']);
      expect(result.items[0].stats).toEqual({ attempts: 4, correct: 3, accuracyPercent: 75 });
    });

    it('expõe stats null na listagem quando a questão ainda não tem tentativas', async () => {
      questionsRepository.count.mockResolvedValue(1);
      questionsRepository.findMany.mockResolvedValue([{ ...baseQuestion, alternatives }]);

      const result = await service.findAll('user-1', { page: 1, limit: 20 });

      expect(result.items[0].stats).toBeNull();
    });

    it('inclui stats no detalhe da questão', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionAttemptsRepository.countsByQuestionIds.mockResolvedValue(
        new Map([['question-1', { attempts: 2, correct: 1 }]]),
      );

      const result = await service.findById('user-1', 'question-1', false);

      expect(result.stats).toEqual({ attempts: 2, correct: 1, accuracyPercent: 50 });
    });

    it('retorna stats já contando a tentativa registrada', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionAttemptsRepository.countsByQuestionIds.mockResolvedValue(
        new Map([['question-1', { attempts: 1, correct: 1 }]]),
      );

      const result = await service.answer('user-1', 'question-1', { selectedPosition: 3 });

      expect(result.stats).toEqual({ attempts: 1, correct: 1, accuracyPercent: 100 });
    });
  });

  describe('findSimilar', () => {
    const similarQuestion = (overrides: Record<string, unknown> = {}) => ({
      ...baseQuestion,
      id: 'question-2',
      alternatives,
      ...overrides,
    });

    it('prioriza questões do mesmo assunto e exclui a própria', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionsRepository.findMany.mockResolvedValue([
        similarQuestion({ id: 'question-3' }),
        similarQuestion({ id: 'question-2', topicId: 'topic-2' }),
        { ...baseQuestion, alternatives },
      ]);

      const result = await service.findSimilar('user-1', 'question-1', 5);

      expect(questionsRepository.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: { in: ['ws-1'] },
          OR: expect.arrayContaining([{ topicId: 'topic-1' }]),
        }),
        expect.objectContaining({ take: 60 }),
      );
      expect(result.items.map((item) => item.id)).toEqual(['question-3', 'question-2']);
      expect(result.limit).toBe(5);
    });

    it('respeita o limite informado e o teto de segurança', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionsRepository.findMany.mockResolvedValue([]);

      await expect(service.findSimilar('user-1', 'question-1', 999)).resolves.toMatchObject({
        items: [],
        limit: 12,
      });
      await expect(service.findSimilar('user-1', 'question-1')).resolves.toMatchObject({
        limit: 5,
      });
    });

    it('usa a fronteira de visibilidade do usuário (workspace pessoal + banco)', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });
      questionsRepository.findMany.mockResolvedValue([]);
      questionAccessService.getBankWorkspace.mockResolvedValue({
        id: 'ws-banco',
        name: 'Banco Lumina',
        type: 'INSTITUTION',
      });

      await service.findSimilar('user-1', 'question-1', 5);

      expect(questionsRepository.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ workspaceId: { in: ['ws-1', 'ws-banco'] } }),
        expect.anything(),
      );
    });

    it('lança NotFoundException para questão de outro workspace', async () => {
      questionsRepository.findById.mockResolvedValue({
        ...baseQuestion,
        workspaceId: 'outro-workspace',
        alternatives,
      });

      await expect(service.findSimilar('user-1', 'question-1', 5)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('similarQuestionSource', () => {
    it('devolve o gabarito e as explicações apenas para a camada de IA', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, alternatives });

      const result = await service.similarQuestionSource('user-1', 'question-1');

      expect(result).toMatchObject({
        id: 'question-1',
        subject: 'Matemática',
        topic: 'Funções exponenciais',
        difficulty: QuestionDifficulty.MEDIA,
        hasImage: false,
      });
      expect(result.alternatives).toEqual([
        { text: '4', isCorrect: false, explanation: undefined },
        { text: '6', isCorrect: false, explanation: undefined },
        { text: '8', isCorrect: true, explanation: undefined },
        { text: '10', isCorrect: false, explanation: undefined },
      ]);
    });

    it('recusa referência com menos de duas alternativas', async () => {
      questionsRepository.findById.mockResolvedValue({
        ...baseQuestion,
        alternatives: [alternatives[2]],
      });

      await expect(
        service.similarQuestionSource('user-1', 'question-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('recusa referência sem exatamente uma alternativa correta', async () => {
      questionsRepository.findById.mockResolvedValue({
        ...baseQuestion,
        alternatives: alternatives.map((alternative) => ({ ...alternative, isCorrect: true })),
      });

      await expect(
        service.similarQuestionSource('user-1', 'question-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('createGeneratedQuestion', () => {
    const generatedInput = {
      sourceQuestionId: 'question-1',
      subject: 'Matemática',
      topic: 'Funções exponenciais',
      subjectId: 'subject-1',
      topicId: 'topic-1',
      difficulty: QuestionDifficulty.MEDIA,
      stem: 'Uma cultura começa com 3 bactérias e dobra a cada hora. Quantas haverá após 3 horas?',
      explanation: 'A população é 3 · 2^t. Para t = 3, temos 24.',
      alternatives: [
        { text: '9', isCorrect: false, explanation: 'Não representa as dobras.' },
        { text: '12', isCorrect: false, explanation: 'Representa duas horas.' },
        { text: '24', isCorrect: true, explanation: '3 · 2^3 = 24.' },
        { text: '48', isCorrect: false, explanation: 'Representa quatro horas.' },
      ],
      metadata: {
        generator: 'LUMINIA',
        generatedFromQuestionId: 'question-1',
        promptVersion: 'similar-question-2026-11-06',
      },
    };

    it('salva como questão gerada no workspace pessoal e esconde o gabarito na resposta', async () => {
      questionsRepository.create.mockResolvedValue({
        ...baseQuestion,
        id: 'generated-1',
        sourceType: 'GENERATED',
        sourceName: 'LuminIA',
        sourceId: 'question-1',
        exam: 'LuminIA',
        year: null,
        examNumber: null,
        stem: generatedInput.stem,
        explanation: generatedInput.explanation,
        alternatives: generatedInput.alternatives.map((alternative, index) => ({
          id: `generated-alt-${index + 1}`,
          questionId: 'generated-1',
          text: alternative.text,
          position: index + 1,
          isCorrect: alternative.isCorrect,
          explanation: alternative.explanation,
        })),
      });

      const result = await service.createGeneratedQuestion('user-1', generatedInput);

      expect(questionsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws-1',
          createdBy: 'user-1',
          sourceType: 'GENERATED',
          sourceName: 'LuminIA',
          sourceId: 'question-1',
          exam: 'LuminIA',
          year: null,
          subjectId: 'subject-1',
          topicId: 'topic-1',
          metadata: generatedInput.metadata,
        }),
      );
      expect(result.id).toBe('generated-1');
      expect(result.canManage).toBe(true);
      expect(result.alternatives[0]).not.toHaveProperty('isCorrect');
    });

    it('recusa alternativas repetidas antes de gravar', async () => {
      await expect(
        service.createGeneratedQuestion('user-1', {
          ...generatedInput,
          alternatives: generatedInput.alternatives.map((alternative, index) =>
            index === 1 ? { ...alternative, text: ' 9 ' } : alternative,
          ),
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(questionsRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('Banco Multibancas: formatos e visibilidade', () => {
    const vf = {
      ...baseQuestion,
      type: 'TRUE_FALSE',
      answerData: {
        statements: [
          { label: 'I', text: 'A', correct: true },
          { label: 'II', text: 'B', correct: false },
        ],
      },
      alternatives: [],
    };

    it('corrige V/F com nota parcial e grava a resposta', async () => {
      questionsRepository.findById.mockResolvedValue(vf);
      const result = await service.answer('user-1', 'question-1', { response: { answers: [true, true] } });
      expect(result).toMatchObject({ type: 'TRUE_FALSE', isCorrect: false, score: 0.5, selectedPosition: null, expected: [true, false] });
      expect(questionAttemptsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ selectedPosition: null, response: { answers: [true, true] }, score: 0.5, isCorrect: false }),
        prisma,
      );
      expect(questionProgressRepository.recordAttempt).toHaveBeenCalledWith('user-1', 'question-1', false, prisma);
    });

    it('recusa resposta que não combina com o formato', async () => {
      questionsRepository.findById.mockResolvedValue(vf);
      await expect(service.answer('user-1', 'question-1', { response: { answers: [true] } })).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.answer('user-1', 'question-1', { selectedPosition: 1 })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('discursiva só conta no desempenho depois da autoavaliação', async () => {
      const discursive = { ...baseQuestion, type: 'DISCURSIVE', answerData: { expected: 'Fotossíntese' }, alternatives: [] };
      questionsRepository.findById.mockResolvedValue(discursive);
      const result = await service.answer('user-1', 'question-1', { response: { text: 'É a fotossíntese.' } });
      expect(result).toMatchObject({ needsSelfAssessment: true, score: null, expected: { expected: 'Fotossíntese', rubric: null } });
      expect(questionProgressRepository.recordAttempt).not.toHaveBeenCalled();
      expect(topicMasteryService.registerAttempt).not.toHaveBeenCalled();

      prisma.questionAttempt = {
        findFirst: vi.fn().mockResolvedValue({ id: 'tentativa-1', score: null }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      };
      const assessed = await service.selfAssess('user-1', 'question-1', 'tentativa-1', { score: 1 });
      expect(assessed).toMatchObject({ isCorrect: true, score: 1, needsSelfAssessment: false });
      expect(prisma.questionAttempt.updateMany).toHaveBeenCalledWith({ where: { id: 'tentativa-1', score: null }, data: { score: 1, isCorrect: true } });
      expect(questionProgressRepository.recordAttempt).toHaveBeenCalledWith('user-1', 'question-1', true, prisma);

      prisma.questionAttempt.findFirst.mockResolvedValue({ id: 'tentativa-1', score: 1 });
      await expect(service.selfAssess('user-1', 'question-1', 'tentativa-1', { score: 0 })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('a figura da resposta esperada não aparece para quem ainda não respondeu', async () => {
      const [figura, resolucao, doItem] = ['1', '2', '3'].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
      const asset = (id: string) => ({ id, alt: 'Figura', mimeType: 'image/png', kind: 'FIGURE' });
      const part = { ...baseQuestion, id: 'item-a', partLabel: 'a', type: 'DISCURSIVE', status: 'PUBLISHED', stem: `Veja ![g](asset:${doItem})`, answerData: { expected: `![r](asset:${resolucao})` }, alternatives: [], assets: [] };
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, type: 'COMPOSITE', stem: 'Texto-base', alternatives: [], assets: [figura, resolucao, doItem].map(asset), parts: [part] });
      questionAttemptsRepository.countsByQuestionIds.mockResolvedValue(new Map());
      const view = await service.findById('user-1', 'question-1', false);
      expect(view.assets?.map((a) => a.id)).toEqual([figura]);
      expect(JSON.stringify(view)).not.toContain(resolucao);
    });

    it('o subitem aberto sozinho leva o texto-base e usa as imagens da questão-mãe', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, id: 'item-a', parentId: 'mae-1', partLabel: 'a', type: 'DISCURSIVE', answerData: { expected: 'X' }, alternatives: [], parent: { id: 'mae-1', stem: 'Leia o texto.', assets: [] } });
      questionAttemptsRepository.countsByQuestionIds.mockResolvedValue(new Map());
      await expect(service.findById('user-1', 'item-a', false)).resolves.toMatchObject({ partLabel: 'a', parent: { id: 'mae-1', stem: 'Leia o texto.', assets: [] } });
      prisma.questionAsset = { findFirst: vi.fn().mockResolvedValue({ data: new Uint8Array([1]), mimeType: 'image/png', storageKey: null }) };
      await service.getAsset('user-1', 'item-a', 'img-1');
      expect(prisma.questionAsset.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'img-1', questionId: { in: ['item-a', 'mae-1'] } } }));
    });

    it('a adaptada usa as figuras da original', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, metadata: { adaptation: { goal: 'EASIER', assetsFrom: 'original' } } });
      prisma.questionAsset = { findFirst: vi.fn().mockResolvedValue({ data: new Uint8Array([1]), mimeType: 'image/png', storageKey: null }) };
      await service.getAsset('user-1', 'question-1', 'img-1');
      expect(prisma.questionAsset.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'img-1', questionId: { in: ['question-1', 'original'] } } }));
    });

    it('sem acesso ao espaço, a figura só abre para quem recebeu a questão na turma', async () => {
      questionsRepository.findById.mockResolvedValue(null);
      prisma.questionAsset = { findFirst: vi.fn().mockResolvedValue({ data: new Uint8Array([1]), mimeType: 'image/png', storageKey: null }) };
      prisma.simulationItem = { findFirst: vi.fn().mockResolvedValue(null) };
      await expect(service.getAsset('aluno', 'question-1', 'img-1')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.questionAsset.findFirst).not.toHaveBeenCalled();
      expect(prisma.simulationItem.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { questionId: 'question-1', simulation: { class: { members: { some: { userId: 'aluno' } } } } } }));
      prisma.simulationItem.findFirst.mockResolvedValue({ question: { id: 'question-1', parentId: null, metadata: null } });
      await expect(service.getAsset('aluno', 'question-1', 'img-1')).resolves.toMatchObject({ mimeType: 'image/png' });
    });

    it('fonte da adaptação: leva a figura solta para o enunciado e recusa outros formatos', async () => {
      const loose = '00000000-0000-4000-8000-000000000001';
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, type: 'MULTIPLE_CHOICE', stem: 'Observe o mapa.', imageUrl: null, alternatives: [{ text: 'A', isCorrect: true, position: 1 }, { text: 'B', isCorrect: false, position: 2 }], assets: [{ id: loose, alt: 'Mapa', mimeType: 'image/png', kind: 'FIGURE' }] });
      const source = await service.adaptationSource('user-1', 'question-1');
      expect(source).toMatchObject({ hasImage: true, assetsFrom: 'question-1' });
      expect(source.stem).toContain(`![Mapa](asset:${loose})`);
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, type: 'DISCURSIVE' });
      await expect(service.adaptationSource('user-1', 'question-1')).rejects.toBeInstanceOf(BadRequestException);
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, type: 'MULTIPLE_CHOICE', parentId: 'mae' });
      await expect(service.adaptationSource('user-1', 'question-1')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('o texto-base do subitem não traz a figura da resposta nem a de outro item', async () => {
      const [figura, resolucao, doIrmao] = ['1', '2', '3'].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
      const assets = [figura, resolucao, doIrmao].map((id) => ({ id, alt: 'Figura', mimeType: 'image/png', kind: 'FIGURE' }));
      const parts = [
        { stem: 'Calcule.', answerData: { expected: `![r](asset:${resolucao})` }, alternatives: [] },
        { stem: `Veja ![g](asset:${doIrmao})`, answerData: { expected: 'Y' }, alternatives: [] },
      ];
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, id: 'item-a', parentId: 'mae-1', partLabel: 'a', type: 'DISCURSIVE', answerData: { expected: 'X' }, alternatives: [], parent: { id: 'mae-1', stem: 'Leia o texto.', assets, parts } });
      questionAttemptsRepository.countsByQuestionIds.mockResolvedValue(new Map());
      const view = await service.findById('user-1', 'item-a', false);
      expect(view.parent?.assets.map((a) => a.id)).toEqual([figura]);
      expect(JSON.stringify(view)).not.toContain(resolucao);
    });

    it('subitens: a questão-mãe não é respondida diretamente', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, type: 'COMPOSITE', alternatives: [] });
      await expect(service.answer('user-1', 'question-1', { response: {} })).rejects.toThrow('Responda cada subitem');
    });

    it('rascunho não existe para quem não gerencia o banco', async () => {
      questionsRepository.findById.mockResolvedValue({ ...baseQuestion, workspaceId: 'ws-1', status: 'DRAFT', alternatives });
      await expect(service.findById('user-1', 'question-1', false)).rejects.toBeInstanceOf(NotFoundException);
      questionAccessService.hasManagePermission.mockResolvedValue(true);
      questionAttemptsRepository.countsByQuestionIds.mockResolvedValue(new Map());
      await expect(service.findById('user-1', 'question-1', false)).resolves.toMatchObject({ status: 'DRAFT' });
    });

    it('a visão do aluno mostra as afirmações sem o gabarito e a origem da questão', async () => {
      questionsRepository.findById.mockResolvedValue({
        ...vf,
        examRef: { id: 'exam-1', name: 'FUVEST 2024', year: 2024, series: { id: 's-1', name: 'FUVEST', examName: 'FUVEST', board: { id: 'b-1', name: 'Fundação Universitária para o Vestibular', shortName: 'FUVEST' } } },
        examPaperQuestions: [{ number: 12, pageNumber: 4, paper: { id: 'p-1', bookletName: 'Prova V', bookletColor: null, language: null, phase: { name: '1ª fase', application: { name: 'Regular' } } } }],
        assets: [{ id: 'asset-1', alt: 'Gráfico', mimeType: 'image/png' }],
      });
      const view = await service.findById('user-1', 'question-1', false);
      expect(view.format).toEqual({ statements: [{ label: 'I', text: 'A' }, { label: 'II', text: 'B' }] });
      expect(JSON.stringify(view)).not.toContain('"correct"');
      expect(view.answerData).toBeUndefined();
      expect(view.provenance).toMatchObject({ board: { shortName: 'FUVEST' }, phase: '1ª fase', application: 'Regular', booklet: 'Prova V', originalNumber: 12, page: 4 });
      expect(view.assets).toEqual([{ id: 'asset-1', alt: 'Gráfico', kind: 'FIGURE', url: '/questions/question-1/assets/asset-1' }]);
    });

    it('a listagem do aluno pede só publicadas e sem subitens', async () => {
      questionsRepository.count.mockResolvedValue(0);
      questionsRepository.findMany.mockResolvedValue([]);
      await service.findAll('user-1', {} as any);
      const where = questionsRepository.count.mock.calls[0][0];
      expect(where.parentId).toBeNull();
      expect(where.AND).toEqual([{ OR: [{ status: 'PUBLISHED' }, { workspaceId: 'ws-1' }] }]);
    });
  });
});
