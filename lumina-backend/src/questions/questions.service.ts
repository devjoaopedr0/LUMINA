import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, QuestionDifficulty, QuestionSourceType, QuestionStatus, QuestionType, UserQuestionProgress, Workspace } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { StorageService } from '../storage/storage.service';
import { QuestionAccessService } from './question-access.service';
import {
  AttemptCounts,
  QuestionAttemptsRepository,
} from './question-attempts.repository';
import { UserQuestionProgressRepository, UserQuestionState } from './user-question-progress.repository';
import { CreateQuestionDto } from './dto/create-question.dto';
import { CreateAttemptDto, SelfAssessmentDto } from './dto/create-attempt.dto';
import {
  AlternativeFeedbackDto,
  AttemptResultDto,
  PaginatedQuestionsDto,
  QuestionAssetDto,
  QuestionResponseDto,
  QuestionStatsDto,
  QuestionUserProgressDto,
  SimilarQuestionsDto,
} from './dto/question-response.dto';
import { QuestionHintDto } from './dto/question-resolution.dto';
import { findEnemItemStats, type EnemItemStats } from './enem-item-stats/enem-item-stats';
import { ErrorNotebookEntryDto } from './dto/error-notebook.dto';
import { ErrorNotebookService } from './error-notebook.service';
import { TopicMasteryService } from './topic-mastery.service';
import { QueryQuestionsDto, QuestionSort } from './dto/query-questions.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { QUESTION_HINTS_PROVIDER, QuestionHintsService } from './hints/question-hints.service';
import { HintProvider } from './hints/hint-provider.interface';
import { QuestionAssetInfo, QuestionWithAlternatives, QuestionsRepository } from './questions.repository';
import { buildQuestionTutorContext, TutorMode } from './question-tutor-context';
import { SubjectsRepository } from './subjects.repository';
import { ExamsRepository } from './exams.repository';
import { QuestionTextSearchRepository } from './question-text-search.repository';
import { ENEM_MATRIX, areaForSubject, findSkill } from './enem-skills/enem-matrix';
import { AnswerDataError, assetsOutsideStem, citedAssets, gradeResponse } from './question-formats';
import { formatView, provenanceView, safeAnswerData, typeLabel } from './question-view';
import { PUBLISHED_QUESTION } from './question-visibility';

import { teacherSubjectsOf, teachesSubject } from '../users/teacher-subjects';
interface QuestionClassification {
  subject: string;
  topic: string;
  exam: string;
  subjectId: string | null;
  topicId: string | null;
  examId: string | null;
}

/** Dados internos da questão usados para gerar uma variação. Inclui o
 * gabarito e as explicações — por isso este tipo nunca deve ser devolvido
 * diretamente ao cliente. */
export interface SimilarQuestionGenerationSource {
  id: string;
  subject: string;
  topic: string;
  subjectId: string | null;
  topicId: string | null;
  difficulty: QuestionDifficulty;
  exam: string;
  year: number | null;
  stem: string;
  explanation: string | null;
  hasImage: boolean;
  alternatives: {
    text: string;
    isCorrect: boolean;
    explanation: string | null;
  }[];
}

export interface GeneratedQuestionInput {
  sourceQuestionId: string;
  subject: string;
  topic: string;
  subjectId: string | null;
  topicId: string | null;
  difficulty: QuestionDifficulty;
  stem: string;
  explanation: string;
  alternatives: {
    text: string;
    isCorrect: boolean;
    explanation?: string | null;
  }[];
  /** Adaptação feita por um professor: credita a prova de origem. */
  adaptedFrom?: { exam: string; year: number | null; imageUrl: string | null };
  metadata: Prisma.JsonValue;
}

export interface AdaptationSource extends SimilarQuestionGenerationSource {
  imageUrl: string | null;
  /** Questão onde as figuras estão guardadas (a original, mesmo ao adaptar uma adaptação). */
  assetsFrom: string;
}

/** Nome da origem das questões adaptadas; também é o filtro "minhas adaptações". */
export const ADAPTED_SOURCE_NAME = 'Adaptada pelo professor';

@Injectable()
export class QuestionsService {
  private readonly logger = new Logger(QuestionsService.name);

  private static readonly MAX_ALTERNATIVES = 6;
  private static readonly DEFAULT_SIMILAR_LIMIT = 5;
  private static readonly MAX_SIMILAR_LIMIT = 12;

  constructor(
    private readonly prisma: PrismaService,
    private readonly questionsRepository: QuestionsRepository,
    private readonly questionAttemptsRepository: QuestionAttemptsRepository,
    private readonly questionAccessService: QuestionAccessService,
    private readonly questionProgressRepository: UserQuestionProgressRepository,
    private readonly subjectsRepository: SubjectsRepository,
    private readonly examsRepository: ExamsRepository,
    private readonly textSearchRepository: QuestionTextSearchRepository,
    @Inject(QUESTION_HINTS_PROVIDER) private readonly hintProvider: HintProvider,
    private readonly hintsService: QuestionHintsService,
    private readonly errorNotebookService: ErrorNotebookService,
    private readonly topicMasteryService: TopicMasteryService,
    // Imagens guardadas fora do banco (Captura Inteligente). Opcional nos testes.
    @Optional() private readonly storage?: StorageService,
  ) {}

  async create(userId: string, dto: CreateQuestionDto): Promise<QuestionResponseDto> {
    const workspaceId = dto.workspaceId
      ? await this.resolveTargetWorkspaceId(userId, dto.workspaceId)
      : (await this.questionAccessService.getPersonalWorkspaceOrThrow(userId)).id;
    this.validateAlternatives(dto.alternatives);
    const classification = await this.resolveClassification(dto);
    const teacher = await this.prisma.teacherProfile.findUnique({ where: { userId } });
    if (teacher && !teachesSubject(teacher, classification.subject)) {
      throw new BadRequestException(`Suas matérias cadastradas são: ${teacherSubjectsOf(teacher).join(', ')}. Crie questões delas.`);
    }

    const question = await this.questionsRepository.create({
      workspaceId,
      createdBy: userId,
      sourceType: teacher ? QuestionSourceType.PARTNER : (dto.sourceType ?? QuestionSourceType.OFFICIAL),
      sourceName: teacher ? 'Professor da Lumina' : (dto.sourceName?.trim() || 'Lumina'),
      sourceId: null,
      contentHash: null,
      subject: classification.subject,
      topic: classification.topic,
      difficulty: dto.difficulty,
      exam: classification.exam,
      year: dto.year ?? null,
      examNumber: dto.examNumber ?? null,
      stem: dto.stem.trim(),
      explanation: dto.explanation?.trim() || null,
      imageUrl: dto.imageUrl?.trim() || null,
      subjectId: classification.subjectId,
      topicId: classification.topicId,
      examId: classification.examId,
      alternatives: this.normalizeAlternatives(dto.alternatives),
    });

    // Autor vê a correta logo após criar/editar.
    return this.toAuthorResponse(question, true);
  }

  async findAll(userId: string, query: QueryQuestionsDto): Promise<PaginatedQuestionsDto> {
    const [personal, bank] = await Promise.all([
      this.questionAccessService.getPersonalWorkspace(userId),
      this.questionAccessService.getBankWorkspace(),
    ]);
    const workspaceIds = unique(
      [personal?.id, bank?.id].filter((id): id is string => Boolean(id)),
    );

    // Subitens vêm dentro da questão-mãe. Rascunho, revisão, rejeitada e
    // arquivada do banco só aparecem para quem o gerencia; no workspace
    // pessoal o dono vê tudo o que é dele.
    const canManageBank = bank ? await this.questionAccessService.hasManagePermission(userId, bank.id) : false;
    const where: Prisma.QuestionWhereInput = { workspaceId: { in: workspaceIds }, parentId: null };
    const and: Prisma.QuestionWhereInput[] = [];
    if (!canManageBank) {
      and.push({ OR: [{ status: QuestionStatus.PUBLISHED }, ...(personal ? [{ workspaceId: personal.id }] : [])] });
    }
    if (query.status) where.status = query.status;
    // Filtros de uma opção (antigos) e de várias opções viram uma lista só.
    const many = <T>(one: T | undefined, list: T[] | undefined): T[] => [...new Set([...(one !== undefined && one !== null && one !== '' ? [one] : []), ...(list ?? [])])];
    // Uma opção continua igualdade simples; várias viram { in }.
    const oneOrIn = <T>(list: T[]): T | { in: T[] } => (list.length === 1 ? list[0] : { in: list });
    const types = many(query.type, query.types);
    if (types.length) where.type = oneOrIn(types);
    const boardIds = many(query.boardId, query.boardIds);
    if (query.seriesId) and.push({ examRef: { seriesId: query.seriesId } });
    else if (boardIds.length) and.push({ examRef: { series: { boardId: oneOrIn(boardIds) } } });
    const exams = many(query.exam, query.exams);
    if (exams.length === 1) where.exam = this.contains(exams[0]);
    else if (exams.length > 1) and.push({ OR: exams.map((exam) => ({ exam: this.contains(exam) })) });
    if (and.length) where.AND = and;
    if (query.subject) where.subject = this.contains(query.subject);
    if (query.topic) where.topic = this.contains(query.topic);
    const subjectIds = many(query.subjectId, query.subjectIds);
    if (subjectIds.length) where.subjectId = oneOrIn(subjectIds);
    if (query.topicId) where.topicId = query.topicId;
    if (query.examId) where.examId = query.examId;
    const difficulties = many(query.difficulty, query.difficulties);
    if (difficulties.length) where.difficulty = oneOrIn(difficulties);
    const years = many(query.year, query.years);
    if (years.length) where.year = oneOrIn(years);
    if (query.sourceType) where.sourceType = query.sourceType;
    if (query.adapted) {
      where.workspaceId = { in: personal ? [personal.id] : [] };
      where.sourceName = ADAPTED_SOURCE_NAME;
    }
    if (query.examNumber) where.examNumber = query.examNumber;
    if (query.enemSkill) where.enemSkill = query.enemSkill;
    else if (query.enemArea) where.enemSkill = { startsWith: `${query.enemArea}-` };

    // Busca por palavra-chave passa por um pré-filtro de ids que ignora
    // acento e maiúsculas (unaccent no banco). O restante da listagem
    // (paginação, ordenação, total e estatísticas) continua no Prisma, e o
    // filtro antigo em `stem` sai daqui para não restringir duas vezes —
    // ver QuestionTextSearchRepository.
    if (query.search?.trim()) {
      const ids = await this.textSearchRepository.findIdsMatching(
        query.search,
        workspaceIds,
      );
      where.id = { in: ids };
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [total, rows] = await Promise.all([
      this.questionsRepository.count(where),
      this.questionsRepository.findMany(where, {
        skip: (page - 1) * limit,
        take: limit,
        orderBy: this.resolveSort(query.sort),
      }),
    ]);

    // Estatísticas agregadas de acerto de todas as questões da página — uma
    // única consulta, sem N+1.
    // Junto com ela, o progresso do aluno nas questões da página (favorita,
    // marcada para revisar, já respondeu), também sem N+1. É o que permite à
    // interface mostrar o estado real de cada cartão.
    const questionIds = rows.map((question) => question.id);
    const [statsByQuestion, progressRows] = await Promise.all([
      this.questionAttemptsRepository.countsByQuestionIds(questionIds),
      this.questionProgressRepository.findManyForQuestions(userId, questionIds),
    ]);
    const progressByQuestion = new Map(progressRows.map((progress) => [progress.questionId, progress]));

    return {
      items: rows.map((question) => ({
        ...this.toResponse(
          question,
          question.workspaceId === personal?.id ||
            (question.workspaceId === bank?.id && canManageBank),
          QuestionsService.toStats(statsByQuestion.get(question.id)),
        ),
        progress: QuestionsService.toUserProgress(progressByQuestion.get(question.id)),
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      limit,
      canManageBank,
    };
  }

  /** Detalhe de uma questão. Por padrão as alternativas vêm sem marcar a
   * correta (modo resposta/estudo); `includeAnswer` é o modo autor (mostra
   * is_correct para edição) e só é liberado para quem pode gerenciar a
   * questão — no banco público, somente o admin. */
  async findById(
    userId: string,
    id: string,
    includeAnswer: boolean,
  ): Promise<QuestionResponseDto> {
    const question = await this.findAccessible(userId, id);
    const stats = (await this.questionAttemptsRepository.countsByQuestionIds([question.id])).get(
      question.id,
    );
    if (includeAnswer) {
      await this.questionAccessService.assertCanManage(userId, question.workspaceId);
      return this.toAuthorResponse(question, true, QuestionsService.toStats(stats));
    }
    const personal = await this.questionAccessService.getPersonalWorkspace(userId);
    const progress = await this.questionProgressRepository.find(userId, question.id);
    return {
      ...this.toResponse(
        question,
        question.workspaceId === personal?.id ||
          (await this.questionAccessService.hasManagePermission(userId, question.workspaceId)),
        QuestionsService.toStats(stats),
      ),
      progress: QuestionsService.toUserProgress(progress),
    };
  }

  async update(userId: string, id: string, dto: UpdateQuestionDto): Promise<QuestionResponseDto> {
    const question = await this.findAccessible(userId, id);
    await this.questionAccessService.assertCanManage(userId, question.workspaceId);

    const classification = await this.resolveClassification(dto, {
      subject: question.subject,
      topic: question.topic,
      exam: question.exam,
      subjectId: question.subjectId,
      topicId: question.topicId,
      examId: question.examId,
    });
    const teacher = await this.prisma.teacherProfile.findUnique({ where: { userId } });
    if (teacher && !teachesSubject(teacher, classification.subject)) {
      throw new BadRequestException(`Suas matérias cadastradas são: ${teacherSubjectsOf(teacher).join(', ')}. Edite questões delas.`);
    }

    const data: Prisma.QuestionUpdateInput = {};
    if (dto.subject !== undefined || dto.subjectId !== undefined) data.subject = classification.subject;
    if (dto.topic !== undefined || dto.topicId !== undefined) data.topic = classification.topic;
    if (dto.exam !== undefined || dto.examId !== undefined) data.exam = classification.exam;
    if (classification.subjectId && classification.subjectId !== question.subjectId) {
      data.subjectRef = { connect: { id: classification.subjectId } };
    }
    if (classification.topicId !== question.topicId) data.topicRef = classification.topicId ? { connect: { id: classification.topicId } } : { disconnect: true };
    if (classification.examId !== question.examId) data.examRef = classification.examId ? { connect: { id: classification.examId } } : { disconnect: true };
    if (dto.difficulty !== undefined) data.difficulty = dto.difficulty;
    if (dto.year !== undefined) data.year = dto.year;
    if (dto.examNumber !== undefined) data.examNumber = dto.examNumber;
    if (dto.stem !== undefined) data.stem = dto.stem.trim();
    if (dto.explanation !== undefined) data.explanation = dto.explanation?.trim() || null;
    if (dto.imageUrl !== undefined) data.imageUrl = dto.imageUrl?.trim() || null;
    if (dto.sourceType !== undefined && !teacher) data.sourceType = dto.sourceType;
    if (dto.sourceName !== undefined && !teacher) data.sourceName = dto.sourceName.trim();
    if (dto.enemSkill !== undefined) Object.assign(data, this.manualEnemSkill(dto.enemSkill, classification.subject));

    if (dto.alternatives !== undefined) {
      this.validateAlternatives(dto.alternatives);
      const alternatives = this.normalizeAlternatives(dto.alternatives);

      // Troca de alternativas dentro da mesma transação: atualiza os campos
      // da questão e substitui as alternativas antigas pelas novas.
      await this.prisma.$transaction(async (tx) => {
        await this.questionsRepository.updateFields(id, data, tx);
        await this.questionsRepository.deleteAlternatives(id, tx);
        await this.questionsRepository.createAlternatives(id, alternatives, tx);
      });
    } else {
      await this.questionsRepository.updateFields(id, data);
    }

    const updated = await this.questionsRepository.findById(id);
    return this.toAuthorResponse(updated as QuestionWithAlternatives, true);
  }

  async remove(userId: string, id: string): Promise<void> {
    const question = await this.findAccessible(userId, id);
    await this.questionAccessService.assertCanManage(userId, question.workspaceId);
    await this.questionsRepository.delete(question.id);
  }

  /** Registra a resposta do usuário, atualiza o progresso da questão e
   * devolve o resultado (acerto + qual era a alternativa correta). O gabarito
   * nunca é exposto antes disso. */
  async answer(
    userId: string,
    questionId: string,
    dto: CreateAttemptDto,
  ): Promise<AttemptResultDto> {
    const question = await this.findAccessible(userId, questionId);
    if (question.type !== QuestionType.MULTIPLE_CHOICE) {
      return this.answerFormat(userId, question, dto);
    }
    if (dto.selectedPosition === undefined) {
      throw new BadRequestException('Escolha uma alternativa.');
    }
    const selectedPosition = dto.selectedPosition;

    const selected = question.alternatives.find(
      (alternative) => alternative.position === dto.selectedPosition,
    );
    if (!selected) {
      throw new BadRequestException('Alternativa inválida para esta questão.');
    }

    const correct = question.alternatives.find((alternative) => alternative.isCorrect);
    if (!correct) {
      throw new BadRequestException('Esta questão ainda não tem alternativa correta cadastrada.');
    }

    const isCorrect = selected.isCorrect;

    // Tentativa + progresso + caderno de erros na mesma transação: o histórico
    // nunca diverge do contador de desempenho do aluno, e não existe erro no
    // caderno sem a tentativa que o produziu.
    let notebook: ErrorNotebookEntryDto | null = null;
    let attemptId = '';
    await this.prisma.$transaction(async (tx) => {
      const attempt = await this.questionAttemptsRepository.create(
        {
          questionId: question.id,
          workspaceId: question.workspaceId,
          userId,
          selectedPosition,
          isCorrect,
          timeSpent: dto.timeSpent ?? null,
          score: isCorrect ? 1 : 0,
        },
        tx,
      );
      attemptId = attempt.id;
      notebook = await this.applyAttemptEffects(userId, question, isCorrect, tx);
    });

    // Estatísticas agregadas já contando a tentativa recém-registrada.
    const [counts, enemStats] = await Promise.all([
      this.questionAttemptsRepository.countsByQuestionIds([question.id]),
      this.enemStats(question, correct.position),
    ]);

    return {
      // O quadro branco aberto na questão se liga a esta tentativa.
      attemptId,
      type: QuestionType.MULTIPLE_CHOICE,
      isCorrect,
      score: isCorrect ? 1 : 0,
      selectedPosition,
      correctPosition: correct.position,
      // As explicações do autor só saem aqui — depois que o aluno respondeu.
      explanations: QuestionsService.toAlternativeFeedback(
        question.alternatives,
        selectedPosition,
      ),
      stats: QuestionsService.toStats(counts.get(question.id)),
      enemStats,
      // Presente só quando a questão está no caderno (depois de um erro).
      errorNotebook: notebook,
    };
  }

  /**
   * Como os participantes do ENEM responderam esta questão. Só sai junto com o
   * resultado: a alternativa mais marcada entregaria a resposta. É um extra, então
   * uma falha aqui não derruba a resposta já registrada.
   */
  private async enemStats(question: QuestionWithAlternatives, correctPosition: number): Promise<EnemItemStats | null> {
    if (question.exam.trim().toUpperCase() !== 'ENEM') return null;
    try {
      const links = await this.prisma.examPaperQuestion.findMany({
        where: { questionId: question.id },
        select: { number: true, paper: { select: { year: true, edition: true } } },
      });
      return findEnemItemStats(links.map((link) => ({ number: link.number, year: link.paper.year, edition: link.paper.edition })), correctPosition);
    } catch (error) {
      this.logger.warn(`Dados do ENEM da questão ${question.id} não carregaram: ${error instanceof Error ? error.message : error}`);
      return null;
    }
  }

  /**
   * Formatos sem alternativas (docs/BANCO_MULTIBANCAS.md). V/F, somatório,
   * numérica e curta são corrigidas na hora. A discursiva guarda o texto e
   * devolve a resposta esperada; o desempenho só conta depois da
   * autoavaliação (PATCH /questions/:id/attempts/:attemptId/self-assessment).
   */
  private async answerFormat(
    userId: string,
    question: QuestionWithAlternatives,
    dto: CreateAttemptDto,
  ): Promise<AttemptResultDto> {
    if (question.type === QuestionType.COMPOSITE) {
      throw new BadRequestException('Responda cada subitem desta questão.');
    }
    if (question.type === QuestionType.ESSAY) {
      throw new BadRequestException('A redação é enviada pela correção de redação.');
    }
    const answer = safeAnswerData(question.type, question.answerData);
    if (!answer) {
      throw new BadRequestException('Esta questão ainda não tem gabarito cadastrado.');
    }
    let grade: ReturnType<typeof gradeResponse>;
    try {
      grade = gradeResponse(answer, dto.response);
    } catch (error) {
      if (error instanceof AnswerDataError) throw new BadRequestException(error.message);
      throw error;
    }
    const pending = grade.score === null;

    let notebook: ErrorNotebookEntryDto | null = null;
    let attemptId = '';
    await this.prisma.$transaction(async (tx) => {
      const attempt = await this.questionAttemptsRepository.create(
        {
          questionId: question.id,
          workspaceId: question.workspaceId,
          userId,
          selectedPosition: null,
          isCorrect: grade.isCorrect,
          timeSpent: dto.timeSpent ?? null,
          response: (dto.response ?? {}) as Prisma.InputJsonValue,
          score: grade.score,
        },
        tx,
      );
      attemptId = attempt.id;
      if (!pending) notebook = await this.applyAttemptEffects(userId, question, grade.isCorrect, tx);
    });

    const counts = await this.questionAttemptsRepository.countsByQuestionIds([question.id]);
    return {
      attemptId,
      type: question.type,
      isCorrect: grade.isCorrect,
      score: grade.score,
      selectedPosition: null,
      correctPosition: null,
      expected: grade.expected,
      needsSelfAssessment: pending,
      stats: QuestionsService.toStats(counts.get(question.id)),
      errorNotebook: notebook,
    };
  }

  /** Autoavaliação da discursiva: só uma vez, só do próprio aluno. A partir
   * dela a tentativa conta no progresso, no caderno de erros e no domínio. */
  async selfAssess(
    userId: string,
    questionId: string,
    attemptId: string,
    dto: SelfAssessmentDto,
  ): Promise<AttemptResultDto> {
    const question = await this.findAccessible(userId, questionId);
    const attempt = await this.prisma.questionAttempt.findFirst({
      where: { id: attemptId, questionId: question.id, userId },
    });
    if (!attempt) throw new NotFoundException('Tentativa não encontrada.');
    if (question.type !== QuestionType.DISCURSIVE) {
      throw new BadRequestException('Só a discursiva é autoavaliada.');
    }
    if (attempt.score !== null) {
      throw new BadRequestException('Esta resposta já foi avaliada.');
    }
    const isCorrect = dto.score === 1;
    let notebook: ErrorNotebookEntryDto | null = null;
    await this.prisma.$transaction(async (tx) => {
      // Condição no próprio update: duas abas avaliando ao mesmo tempo não contam duas vezes.
      const updated = await tx.questionAttempt.updateMany({
        where: { id: attempt.id, score: null },
        data: { score: dto.score, isCorrect },
      });
      if (updated.count === 0) throw new BadRequestException('Esta resposta já foi avaliada.');
      notebook = await this.applyAttemptEffects(userId, question, isCorrect, tx);
    });
    const answer = safeAnswerData(question.type, question.answerData);
    const counts = await this.questionAttemptsRepository.countsByQuestionIds([question.id]);
    return {
      attemptId: attempt.id,
      type: question.type,
      isCorrect,
      score: dto.score,
      selectedPosition: null,
      correctPosition: null,
      expected: answer && answer.kind === 'DISCURSIVE' ? { expected: answer.expected, rubric: answer.rubric ?? null } : null,
      needsSelfAssessment: false,
      stats: QuestionsService.toStats(counts.get(question.id)),
      errorNotebook: notebook,
    };
  }

  /** Bytes de uma imagem da questão, com a mesma fronteira de acesso da questão. */
  async getAsset(userId: string, questionId: string, assetId: string): Promise<{ data: Uint8Array; mimeType: string }> {
    const question = await this.findForAsset(userId, questionId);
    // O subitem também usa as imagens da questão-mãe; a adaptada, as da original.
    const owners = [question.id, question.parentId, adaptedAssetsFrom(question.metadata)].filter((id): id is string => Boolean(id));
    const asset = await this.prisma.questionAsset.findFirst({
      where: { id: assetId, questionId: { in: owners } },
      select: { data: true, mimeType: true, storageKey: true },
    });
    if (!asset) throw new NotFoundException('Imagem não encontrada.');
    if (asset.data) return { data: asset.data, mimeType: asset.mimeType };
    if (!asset.storageKey || !this.storage) throw new NotFoundException('Imagem não encontrada.');
    return { data: await this.storage.get(asset.storageKey), mimeType: asset.mimeType };
  }

  /**
   * Quem recebeu a questão numa prova ou lista da turma vê as figuras dela,
   * mesmo que a questão esteja no espaço pessoal do professor. Vale só para a
   * imagem: o conteúdo e o gabarito continuam fechados em `findAccessible`.
   */
  private async findForAsset(userId: string, questionId: string): Promise<{ id: string; parentId: string | null; metadata: unknown }> {
    try {
      return await this.findAccessible(userId, questionId);
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
      const item = await this.prisma.simulationItem.findFirst({
        where: { questionId, simulation: { class: { members: { some: { userId } } } } },
        select: { question: { select: { id: true, parentId: true, metadata: true } } },
      });
      if (!item?.question) throw error;
      return item.question;
    }
  }

  /** Progresso, caderno de erros e domínio do assunto depois de uma resposta corrigida. */
  private async applyAttemptEffects(
    userId: string,
    question: QuestionWithAlternatives,
    isCorrect: boolean,
    tx: Prisma.TransactionClient,
  ): Promise<ErrorNotebookEntryDto | null> {
    let notebook: ErrorNotebookEntryDto | null = null;
    await this.questionProgressRepository.recordAttempt(userId, question.id, isCorrect, tx);
    // Errar cria (ou reabre) a entrada do caderno; acertar só evolui uma
    // entrada que já existe. Devolve o estado novo para a interface mostrar
    // sem segunda chamada.
    const entry = await this.errorNotebookService.registerAttempt(
      userId,
      question.id,
      isCorrect,
      tx,
    );
    if (entry) {
      notebook = this.errorNotebookService.toEntryDto(entry);
      // A questão dominada no caderno não deve voltar pela fila manual: a
      // marcação "revisar depois" cumpriu o papel dela. Sem isso, uma questão
      // marcada antes do erro reapareceria na central depois do segundo acerto.
      if (entry.status === 'DOMINADA') {
        await this.questionProgressRepository.setMarkedForReview(
          userId,
          question.id,
          false,
          tx,
        );
      }
    }
    await this.topicMasteryService.registerAttempt(
      userId,
      question.subjectId,
      question.topicId,
      isCorrect,
      tx,
    );
    return notebook;
  }

  /**
   * Dica para destravar a questão sem entregar a resposta. Não grava nada:
   * a dica é ajuda de estudo, não tentativa.
   */
  async hint(userId: string, questionId: string, level?: number): Promise<QuestionHintDto> {
    const question = await this.findAccessible(userId, questionId);
    return this.hintsService.hint(
      {
        stem: question.stem,
        subject: question.subject,
        topic: question.topic,
        difficulty: question.difficulty,
        alternatives: question.alternatives.map((alternative) => ({
          text: alternative.text,
          isCorrect: alternative.isCorrect,
        })),
      },
      level,
    );
  }

  /**
   * Contexto para a LuminIA quando o aluno pede ajuda nesta questão.
   *
   * O cliente manda só o id; enunciado, alternativas e última tentativa são
   * carregados no servidor. Questão inexistente ou de outro workspace não vira
   * contexto (null) — a conversa continua, sem revelar que a questão existe.
   * A alternativa correta só entra no texto depois de uma tentativa registrada.
   */
  async tutorContext(
    userId: string,
    questionId: string,
    mode: TutorMode = 'DIRECT',
  ): Promise<string | null> {
    try {
      const question = await this.findAccessible(userId, questionId);
      const attempt = await this.questionAttemptsRepository.findLatestForUser(
        userId,
        question.id,
      );
      return buildQuestionTutorContext({ ...question, parentStem: question.parent?.stem ?? null }, attempt, mode);
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }

  /** Marca (ou desmarca) a questão para revisar. Sem body, alterna o estado. */
  async toggleMarkedForReview(
    userId: string,
    questionId: string,
    marked?: boolean,
  ): Promise<{ markedForReview: boolean }> {
    const question = await this.findAccessible(userId, questionId);
    const current = await this.questionProgressRepository.find(userId, question.id);
    const next = marked ?? !(current?.markedForReview ?? false);
    await this.questionProgressRepository.setMarkedForReview(userId, question.id, next);
    return { markedForReview: next };
  }

  /** Favorita/desfavorita uma questão. Sem body, alterna o estado atual. */
  async toggleFavorite(
    userId: string,
    questionId: string,
    favorite?: boolean,
  ): Promise<{ isFavorite: boolean }> {
    const question = await this.findAccessible(userId, questionId);
    const current = await this.questionProgressRepository.find(userId, question.id);
    const next = favorite ?? !(current?.isFavorite ?? false);
    await this.questionProgressRepository.setFavorite(userId, question.id, next);
    return { isFavorite: next };
  }

  /** Workspace pessoal do usuário, usado pelas rotas que agem sobre ele
   * (ex: importação de questões). */
  getPersonalWorkspace(userId: string): Promise<Workspace> {
    return this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
  }

  /** Resolve o destino declarado pela importação e aplica a mesma autorização
   * usada na criação manual. O banco central nunca recebe conteúdo sem que o
   * usuário tenha QUESTION_MANAGE. */
  async getImportWorkspace(userId: string, target: 'PERSONAL' | 'BANK' = 'PERSONAL'): Promise<Workspace> {
    if (target === 'PERSONAL') return this.getPersonalWorkspace(userId);
    const bank = await this.questionAccessService.getBankWorkspace();
    if (!bank) throw new NotFoundException('Banco central de questões não encontrado.');
    await this.questionAccessService.assertCanManage(userId, bank.id);
    return bank;
  }

  /** Questões semelhantes à informada (mesmo assunto, depois mesma disciplina,
   * depois mesmo exame), sempre excluindo a própria e limitadas aos workspaces
   * acessíveis ao usuário — a mesma fronteira de visibilidade da listagem. */
  async findSimilar(
    userId: string,
    id: string,
    limit?: number,
  ): Promise<SimilarQuestionsDto> {
    const question = await this.findAccessible(userId, id);

    const parsed = Number(limit);
    const effectiveLimit = Number.isFinite(parsed)
      ? Math.min(Math.max(1, Math.floor(parsed)), QuestionsService.MAX_SIMILAR_LIMIT)
      : QuestionsService.DEFAULT_SIMILAR_LIMIT;

    const [personal, bank] = await Promise.all([
      this.questionAccessService.getPersonalWorkspace(userId),
      this.questionAccessService.getBankWorkspace(),
    ]);
    const workspaceIds = unique(
      [personal?.id, bank?.id].filter((wid): wid is string => Boolean(wid)),
    );

    // Pools de candidatos em ordem de proximidade: cada pool soma pontos de
    // base, e características idênticas à questão de referência somam extras.
    const pools: Array<{ where: Prisma.QuestionWhereInput; base: number }> = [];

    if (question.topicId || question.topic) {
      const topicOr: Prisma.QuestionWhereInput[] = [];
      if (question.topicId) topicOr.push({ topicId: question.topicId });
      if (question.topic) {
        topicOr.push({ topic: { equals: question.topic, mode: 'insensitive' } });
      }
      pools.push({ where: { workspaceId: { in: workspaceIds }, OR: topicOr }, base: 10 });
    }

    if (question.subjectId || question.subject) {
      const subjectOr: Prisma.QuestionWhereInput[] = [];
      if (question.subjectId) subjectOr.push({ subjectId: question.subjectId });
      if (question.subject) {
        subjectOr.push({ subject: { equals: question.subject, mode: 'insensitive' } });
      }
      pools.push({ where: { workspaceId: { in: workspaceIds }, OR: subjectOr }, base: 6 });
    }

    if (question.exam) {
      pools.push({
        where: {
          workspaceId: { in: workspaceIds },
          exam: { equals: question.exam, mode: 'insensitive' },
        },
        base: 3,
      });
    }

    const ranked = new Map<string, { question: QuestionWithAlternatives; score: number }>();
    const consider = (candidate: QuestionWithAlternatives, score: number) => {
      if (candidate.id === id) return;
      if (candidate.status !== QuestionStatus.PUBLISHED || candidate.parentId) return;
      const previous = ranked.get(candidate.id);
      if (!previous || score > previous.score) {
        ranked.set(candidate.id, { question: candidate, score });
      }
    };

    for (const pool of pools) {
      const candidates = await this.questionsRepository.findMany({ ...pool.where, ...PUBLISHED_QUESTION }, {
        skip: 0,
        take: 60,
      });
      for (const candidate of candidates) {
        let score = pool.base;
        if (candidate.topicId && candidate.topicId === question.topicId) score += 8;
        if (candidate.subjectId && candidate.subjectId === question.subjectId) score += 3;
        if (candidate.examId && candidate.examId === question.examId) score += 2;
        if (candidate.difficulty === question.difficulty) score += 1;
        consider(candidate, score);
      }
    }

    const items = [...ranked.values()]
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.question.createdAt.getTime() - a.question.createdAt.getTime(),
      )
      .slice(0, effectiveLimit)
      .map((entry) => this.toResponse(entry.question));

    return { items, limit: effectiveLimit };
  }

  /**
   * Dados completos de uma questão acessível para servir de referência à
   * geração de uma variação. Só a camada de IA recebe o gabarito; a resposta
   * do endpoint é a questão gerada na visão pública.
   */
  async similarQuestionSource(
    userId: string,
    id: string,
  ): Promise<SimilarQuestionGenerationSource> {
    return this.toGenerationSource(await this.findAccessible(userId, id));
  }

  private toGenerationSource(question: QuestionWithAlternatives): SimilarQuestionGenerationSource {
    if (
      question.alternatives.length < 2 ||
      question.alternatives.length > QuestionsService.MAX_ALTERNATIVES
    ) {
      throw new BadRequestException(
        `A questão de referência precisa ter entre 2 e ${QuestionsService.MAX_ALTERNATIVES} alternativas.`,
      );
    }
    const correct = question.alternatives.filter((alternative) => alternative.isCorrect);
    if (correct.length !== 1) {
      throw new BadRequestException(
        'A questão de referência precisa ter exatamente uma alternativa correta.',
      );
    }

    return {
      id: question.id,
      subject: question.subject,
      topic: question.topic,
      subjectId: question.subjectId,
      topicId: question.topicId,
      difficulty: question.difficulty,
      exam: question.exam,
      year: question.year,
      stem: question.stem,
      explanation: question.explanation,
      hasImage: Boolean(question.imageUrl),
      alternatives: question.alternatives.map((alternative) => ({
        text: alternative.text,
        isCorrect: alternative.isCorrect,
        explanation: alternative.explanation,
      })),
    };
  }

  /**
   * Questão que o professor vai adaptar. As figuras que o enunciado não cita
   * entram no fim dele, para a versão adaptada não as perder.
   */
  async adaptationSource(userId: string, id: string): Promise<AdaptationSource> {
    const question = await this.findAccessible(userId, id);
    if (question.type !== 'MULTIPLE_CHOICE') throw new BadRequestException('Por enquanto, só dá para adaptar questões de múltipla escolha.');
    if (question.parentId) throw new BadRequestException('Esta questão depende do texto de outra e ainda não pode ser adaptada.');
    const source = this.toGenerationSource(question);
    const cited = citedAssets([question.stem, ...question.alternatives.map((a) => a.text)]);
    const elsewhere = assetsOutsideStem(question);
    const loose = ((question as { assets?: QuestionAssetInfo[] }).assets ?? []).filter(
      (asset) => asset.kind !== 'ORIGINAL_PAGE' && !cited.has(asset.id.toLowerCase()) && !elsewhere.has(asset.id.toLowerCase()),
    );
    const stem = [question.stem, ...loose.map((asset) => `![${asset.alt.replace(/[[\]\n]/g, ' ')}](asset:${asset.id})`)].join('\n\n');
    return {
      ...source,
      stem,
      hasImage: Boolean(question.imageUrl) || cited.size > 0 || loose.length > 0 || /!\[[^\]]*\]\(https:/i.test(stem),
      imageUrl: question.imageUrl,
      assetsFrom: adaptedAssetsFrom(question.metadata) ?? question.id,
    };
  }

  /**
   * Persiste uma questão gerada pela LuminIA no workspace pessoal de quem
   * pediu. Ela nasce como `GENERATED`, sem vínculo com prova oficial, e guarda
   * nos metadados o modelo, o prompt e a questão de origem para auditoria.
   */
  async createGeneratedQuestion(
    userId: string,
    input: GeneratedQuestionInput,
  ): Promise<QuestionResponseDto> {
    if (
      input.alternatives.length < 2 ||
      input.alternatives.length > QuestionsService.MAX_ALTERNATIVES
    ) {
      throw new BadRequestException(
        `A questão gerada precisa ter entre 2 e ${QuestionsService.MAX_ALTERNATIVES} alternativas.`,
      );
    }
    this.validateAlternatives(input.alternatives);

    const uniqueAlternatives = new Set(
      input.alternatives.map((alternative) =>
        alternative.text.trim().toLocaleLowerCase('pt-BR'),
      ),
    );
    if (uniqueAlternatives.size !== input.alternatives.length) {
      throw new BadRequestException('A questão gerada repetiu alternativas.');
    }

    const stem = input.stem.trim();
    if (!stem) {
      throw new BadRequestException('A questão gerada precisa de um enunciado.');
    }

    const workspace = await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    const question = await this.questionsRepository.create({
      workspaceId: workspace.id,
      createdBy: userId,
      sourceType: QuestionSourceType.GENERATED,
      sourceName: input.adaptedFrom ? ADAPTED_SOURCE_NAME : 'LuminIA',
      sourceId: input.sourceQuestionId,
      contentHash: null,
      subject: input.subject,
      topic: input.topic,
      difficulty: input.difficulty,
      // A variação não pertence à prova de origem; dizer o contrário induziria
      // o aluno a tratá-la como questão oficial.
      exam: input.adaptedFrom ? adaptedExamLabel(input.adaptedFrom) : 'LuminIA',
      year: null,
      examNumber: null,
      stem,
      explanation: input.explanation.trim() || null,
      imageUrl: input.adaptedFrom?.imageUrl ?? null,
      subjectId: input.subjectId,
      topicId: input.topicId,
      examId: null,
      metadata: input.metadata,
      alternatives: this.normalizeAlternatives(input.alternatives),
    });

    return this.toResponse(question, true);
  }

  // ---------------------------------------------------------------------------
  // Helpers privados
  // ---------------------------------------------------------------------------

  /** Valida o workspace de destino informado no create (quando presente) e
   * devolve o id dele. Apenas quem pode gerenciar o workspace consegue
   * publicar nele — o que inclui o admin do banco central. */
  private async resolveTargetWorkspaceId(userId: string, workspaceId: string): Promise<string> {
    await this.questionAccessService.assertCanManage(userId, workspaceId);
    return workspaceId;
  }

  /** Busca a questão e garante que o usuário é membro ativo do workspace dela
   * — usuário de outro workspace não enxerga a questão (nem sabe que existe). */
  /** A questão, se o usuário pode vê-la (fora de PUBLISHED, só quem gerencia o espaço). */
  async findAccessible(userId: string, id: string): Promise<QuestionWithAlternatives> {
    const question = await this.questionsRepository.findById(id);
    if (!question) {
      throw new NotFoundException('Questão não encontrada.');
    }
    await this.questionAccessService.assertCanUse(userId, question.workspaceId);
    // Fora de PUBLISHED, a questão só existe para quem gerencia o workspace dela.
    if (
      question.status !== QuestionStatus.PUBLISHED &&
      !(await this.questionAccessService.hasManagePermission(userId, question.workspaceId))
    ) {
      throw new NotFoundException('Questão não encontrada.');
    }
    return question;
  }

  /** Resolve a classificação estruturada (subject/topic/exam + FKs) a partir
   * do DTO, usando os valores atuais da questão como fallback em updates. */
  private async resolveClassification(
    input: Partial<CreateQuestionDto>,
    current?: QuestionClassification,
  ): Promise<QuestionClassification> {
    let { subject, topic, exam, subjectId, topicId, examId } = current ?? {
      subject: '',
      topic: '',
      exam: '',
      subjectId: null,
      topicId: null,
      examId: null,
    };

    if (input.subjectId) {
      const record = await this.subjectsRepository.findById(input.subjectId);
      if (!record) throw new BadRequestException('Disciplina não encontrada.');
      subjectId = record.id;
      subject = input.subject?.trim() || record.name;
    } else if (input.subject !== undefined) {
      if (!input.subject.trim()) throw new BadRequestException('Informe a disciplina (subject ou subjectId).');
      const record = await this.subjectsRepository.upsertByName(input.subject.trim());
      subjectId = record.id;
      subject = record.name;
    }

    if (input.topicId) {
      const record = await this.subjectsRepository.findTopicById(input.topicId);
      if (!record || (subjectId && record.subjectId !== subjectId)) {
        throw new BadRequestException('Assunto não encontrado ou incompatível com a disciplina.');
      }
      topicId = record.id;
      topic = input.topic?.trim() || record.name;
    } else if (input.topic !== undefined) {
      if (!input.topic.trim()) {
        topic = '';
        topicId = null;
      } else {
        if (!subjectId) throw new BadRequestException('Informe a disciplina antes do assunto.');
        const record = await this.subjectsRepository.upsertTopic(subjectId, input.topic.trim());
        topicId = record.id;
        topic = record.name;
      }
    }

    if (input.examId) {
      const record = await this.examsRepository.findById(input.examId);
      if (!record) throw new BadRequestException('Prova não encontrada.');
      examId = record.id;
      exam = input.exam?.trim() || record.name;
    } else if (input.exam !== undefined) {
      if (!input.exam.trim()) {
        exam = '';
        examId = null;
      } else {
        const record = await this.examsRepository.findOrCreate({
          name: input.exam.trim(),
          year: input.year ?? null,
        });
        examId = record.id;
        exam = record.name;
      }
    }

    if (!subject) {
      throw new BadRequestException('Informe a disciplina (subject ou subjectId).');
    }

    return { subject, topic, exam, subjectId, topicId, examId };
  }

  /** Regras de negócio das alternativas: pelo menos 2, no máximo MAX, textos
   * não vazios e exatamente uma correta. */
  private validateAlternatives(
    alternatives: { text: string; isCorrect: boolean; explanation?: string | null }[],
  ): void {
    const correctCount = alternatives.filter((alternative) => alternative.isCorrect).length;
    if (correctCount !== 1) {
      throw new BadRequestException(
        'É obrigatório marcar exatamente uma alternativa como correta.',
      );
    }
    if (alternatives.some((alternative) => !alternative.text.trim())) {
      throw new BadRequestException('Todas as alternativas precisam de texto.');
    }
  }

  /** Converte alternativas do DTO para o formato persistido, normalizando o
   * texto e atribuindo a posição (1 = A, 2 = B, ...). A explicação do
   * distrator é opcional e normalizada para null quando não vier. */
  private normalizeAlternatives(
    alternatives: { text: string; isCorrect: boolean; explanation?: string | null }[],
  ): { text: string; position: number; isCorrect: boolean; explanation: string | null }[] {
    return alternatives.map((alternative, index) => ({
      text: alternative.text.trim(),
      position: index + 1,
      isCorrect: alternative.isCorrect,
      explanation: alternative.explanation?.trim() || null,
    }));
  }

  private contains(value: string): Prisma.StringFilter {
    return { contains: value, mode: 'insensitive' };
  }

  /** Converte contagens agregadas em estatísticas públicas; null sem tentativas. */
  private static toStats(counts: AttemptCounts | undefined): QuestionStatsDto | null {
    if (!counts || counts.attempts === 0) return null;
    return {
      attempts: counts.attempts,
      correct: counts.correct,
      accuracyPercent: Math.round((counts.correct / counts.attempts) * 100),
    };
  }

  /** Progresso do aluno em uma questão, para a interface saber o estado real
   * (favorita, marcada para revisão, já respondida). null quando o aluno ainda
   * não interagiu com a questão — aí a interface trata como "nada marcado". */
  private static toUserProgress(
    progress: UserQuestionState | null | undefined,
  ): QuestionUserProgressDto | null {
    if (!progress) return null;
    return {
      attempts: progress.attempts,
      correctAttempts: progress.correctAttempts,
      incorrectAttempts: progress.incorrectAttempts,
      lastAttemptAt: progress.lastAttemptAt,
      isFavorite: progress.isFavorite,
      markedForReview: progress.markedForReview,
    };
  }

  /** Explicações por alternativa para o resultado da tentativa. Só entram as
   * alternativas que o AUTOR explicou (a lista vem vazia quando a questão não
   * detalha os distratores) e, como o nome diz, só depois de responder. */
  private static toAlternativeFeedback(
    alternatives: { text: string; position: number; isCorrect: boolean; explanation?: string | null }[],
    selectedPosition: number,
  ): AlternativeFeedbackDto[] {
    return alternatives
      .filter((alternative) => Boolean(alternative.explanation?.trim()))
      .map((alternative) => ({
        position: alternative.position,
        text: alternative.text,
        isCorrect: alternative.isCorrect,
        selected: alternative.position === selectedPosition,
        explanation: (alternative.explanation ?? '').trim(),
      }));
  }

  /** Classificação feita (ou confirmada) por quem gerencia a questão: entra validada. */
  private manualEnemSkill(code: string | null, subject: string): Prisma.QuestionUpdateInput {
    if (code === null) return { enemSkill: null, enemSkillOrigin: null, enemSkillValidated: false, enemSkillNote: null };
    const skill = findSkill(code);
    if (!skill) throw new BadRequestException('Habilidade fora da Matriz de Referência do ENEM.');
    const area = areaForSubject(subject);
    if (area && area !== skill.area) {
      throw new BadRequestException(`A matéria ${subject} é da área ${ENEM_MATRIX[area].name}; escolha uma habilidade dessa área.`);
    }
    return { enemSkill: skill.code, enemSkillOrigin: 'MANUAL', enemSkillValidated: true, enemSkillNote: null };
  }

  private resolveSort(sort: QuestionSort | undefined): Prisma.QuestionOrderByWithRelationInput[] {
    switch (sort) {
      case 'oldest':
        return [{ createdAt: 'asc' }];
      case 'year_desc':
        return [{ year: 'desc' }, { createdAt: 'desc' }];
      case 'year_asc':
        return [{ year: 'asc' }, { createdAt: 'desc' }];
      case 'newest':
      default:
        return [{ createdAt: 'desc' }];
    }
  }

  /** Visão pública: esconde qual alternativa é a correta. */
  private toResponse(
    question: QuestionWithAlternatives,
    canManage = false,
    stats: QuestionStatsDto | null = null,
  ): QuestionResponseDto {
    const outsideStem = assetsOutsideStem(question);
    return {
      id: question.id,
      type: question.type,
      typeLabel: typeLabel(question.type),
      status: question.status,
      answerStatus: question.answerStatus,
      format: formatView(question.type, question.answerData),
      provenance: provenanceView(question),
      assets: assetViews(question).filter((asset) => !outsideStem.has(asset.id.toLowerCase())),
      partLabel: question.partLabel,
      // Subitem aberto sozinho (caderno de erros, revisão): leva o texto-base da questão-mãe.
      parent: question.parent
        ? { id: question.parent.id, stem: question.parent.stem, assets: parentAssetViews(question.parent) }
        : null,
      parts: (question.parts ?? [])
        .filter((part) => canManage || part.status === QuestionStatus.PUBLISHED)
        .map((part) => this.toResponse(part, canManage)),
      sourceType: question.sourceType,
      sourceName: question.sourceName,
      sourceId: question.sourceId,
      subject: question.subject,
      topic: question.topic,
      subjectId: question.subjectId,
      topicId: question.topicId,
      examId: question.examId,
      difficulty: question.difficulty,
      exam: question.exam,
      year: question.year,
      examNumber: question.examNumber,
      stem: question.stem,
      explanation: question.explanation,
      imageUrl: question.imageUrl,
      sourcePdf: sourcePdfFromMetadata(question.metadata),
      enemSkill: enemSkillView(question),
      canManage,
      stats,
      alternatives: question.alternatives.map((alternative) => ({
        id: alternative.id,
        text: alternative.text,
        position: alternative.position,
      })),
      createdAt: question.createdAt,
      updatedAt: question.updatedAt,
    };
  }

  /** Visão de autor: inclui isCorrect e a explicação de cada alternativa (para
   * criar/editar). A visão de responder nunca leva `explanation`: ela revelaria
   * quais alternativas estão erradas — e, portanto, o gabarito. */
  private toAuthorResponse(
    question: QuestionWithAlternatives,
    canManage = true,
    stats: QuestionStatsDto | null = null,
  ): QuestionResponseDto {
    return {
      ...this.toResponse(question, canManage, stats),
      answerData: question.answerData,
      assets: assetViews(question),
      parts: (question.parts ?? []).map((part) => this.toAuthorResponse(part, canManage)),
      alternatives: question.alternatives.map((alternative) => ({
        id: alternative.id,
        text: alternative.text,
        position: alternative.position,
        isCorrect: alternative.isCorrect,
        explanation: alternative.explanation,
      })),
    };
  }
}

function assetViews(question: { id: string; assets?: QuestionAssetInfo[] }): QuestionAssetDto[] {
  return (question.assets ?? []).map((asset) => ({
    id: asset.id,
    alt: asset.alt,
    kind: asset.kind ?? 'FIGURE',
    url: `/questions/${question.id}/assets/${asset.id}`,
  }));
}

/** Imagens do texto-base: sem as da resposta esperada, que entregariam o gabarito, nem as dos subitens. */
function parentAssetViews(parent: NonNullable<QuestionWithAlternatives['parent']>): QuestionAssetDto[] {
  const outsideStem = assetsOutsideStem({ stem: parent.stem, alternatives: [], parts: parent.parts });
  return assetViews(parent).filter((asset) => !outsideStem.has(asset.id.toLowerCase()));
}

/** Questão onde estão as figuras de uma adaptada. Só o servidor grava `metadata.adaptation`. */
function adaptedAssetsFrom(metadata: unknown): string | null {
  const id = (metadata as { adaptation?: { assetsFrom?: unknown } } | null)?.adaptation?.assetsFrom;
  return typeof id === 'string' ? id : null;
}

/** "Adaptada (ENEM 2023)": credita a origem sem passar por questão oficial. */
function adaptedExamLabel(from: { exam: string; year: number | null }): string {
  if (from.exam.startsWith('Adaptada')) return from.exam;
  return `Adaptada (${from.exam}${from.year ? ` ${from.year}` : ''})`;
}

function sourcePdfFromMetadata(metadata: unknown): { url: string; page: number } | null {
  if (!metadata || typeof metadata !== 'object' || !('sourcePdf' in metadata)) return null;
  const pdf = metadata.sourcePdf;
  if (!pdf || typeof pdf !== 'object' || !('url' in pdf) || !('page' in pdf)) return null;
  return typeof pdf.url === 'string' && pdf.url.startsWith('https://download.inep.gov.br/') && Number.isInteger(pdf.page) && (pdf.page as number) > 0
    ? { url: pdf.url, page: pdf.page as number } : null;
}

function enemSkillView(question: { enemSkill?: string | null; enemSkillOrigin?: string | null; enemSkillValidated?: boolean; enemSkillNote?: string | null }): QuestionResponseDto['enemSkill'] {
  const skill = findSkill(question.enemSkill);
  if (!skill) return null;
  return {
    code: skill.code,
    area: skill.area,
    competency: skill.competency,
    text: skill.text,
    origin: question.enemSkillOrigin ?? null,
    validated: question.enemSkillValidated ?? false,
    note: question.enemSkillNote ?? null,
  };
}

/** Remove valores duplicados, preservando a ordem. */
function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}
