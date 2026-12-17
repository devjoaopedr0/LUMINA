import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import {
  ContributionStatus,
  Prisma,
  QuestionAnswerStatus,
  QuestionRevisionAction,
  QuestionSourceType,
  QuestionStatus,
  QuestionType,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { NormalizedQuestion } from '../domain/question-types';
import { QuestionDeduplicator } from '../import/question-deduplicator';
import { QuestionAccessService } from '../question-access.service';
import { AnswerDataError, parseAnswerData } from '../question-formats';
import { QuestionsService } from '../questions.service';
import { SubjectsRepository } from '../subjects.repository';
import { QuestionResponseDto } from '../dto/question-response.dto';
import {
  ApplicationDto,
  AssetUploadDto,
  BankImportDto,
  BankPartDto,
  BankQuestionDto,
  BoardDto,
  EditionDto,
  MergeDto,
  OfficialAnswerKeyDto,
  PaperDto,
  PhaseDto,
  SeriesDto,
  StatusChangeDto,
} from './exam-bank.dto';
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

type Tx = Prisma.TransactionClient;

/** O que a decisão sobre a cópia no banco significa para a contribuição do aluno. */
export function contributionOutcome(status: QuestionStatus): ContributionStatus | null {
  switch (status) {
    case QuestionStatus.PUBLISHED:
      return ContributionStatus.APPROVED;
    case QuestionStatus.REJECTED:
    case QuestionStatus.ARCHIVED:
      return ContributionStatus.REJECTED;
    case QuestionStatus.DRAFT:
      return ContributionStatus.NEEDS_CORRECTION;
    default:
      return null;
  }
}

/** Ajustes de quem grava fora do editor do banco (ex.: Captura Inteligente). */
export interface WriteOptions {
  status?: QuestionStatus;
  sourceType?: QuestionSourceType;
  sourceName?: string;
  sourceId?: string;
  license?: string | null;
  metadata?: Prisma.InputJsonValue;
  /** Sem gabarito, a questão é gravada assim mesmo (acervo pessoal). */
  answerOptional?: boolean;
  /** Nota do histórico. */
  note?: string;
}

const MAX_ASSET_BYTES = 2 * 1024 * 1024;

const EDITOR_INCLUDE = {
  alternatives: { orderBy: { position: 'asc' as const } },
  parts: { include: { alternatives: { orderBy: { position: 'asc' as const } } }, orderBy: { partLabel: 'asc' as const } },
  examPaperQuestions: { select: { id: true, paperId: true, number: true, pageNumber: true } },
} satisfies Prisma.QuestionInclude;

/** Gabarito do caderno inteiro numa transação só (veja applyAnswerKey). */
const ANSWER_KEY_TX_OPTIONS = { maxWait: 10_000, timeout: 60_000 };

/**
 * Banco Multibancas (docs/BANCO_MULTIBANCAS.md): bancas, exames, edições,
 * aplicações, fases e cadernos; cadastro de questões em qualquer formato;
 * revisão e publicação; gabarito oficial; duplicatas; histórico.
 * Tudo, menos o catálogo de leitura, exige gerenciar o banco central.
 */
/** Nome da edição sem o ano no fim (o ano fica no campo próprio); vazio vira o nome do exame. */
export function editionName(typed: string | null | undefined, examName: string, year: number): string {
  const clean = (typed ?? '').trim().replace(new RegExp(`[\\s·/-]*\\(?${year}\\)?$`), '').trim();
  return clean || examName;
}

@Injectable()
export class ExamBankService {
  private readonly deduplicator = new QuestionDeduplicator();

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: QuestionAccessService,
    private readonly questions: QuestionsService,
    private readonly subjects: SubjectsRepository,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Catálogo
  // ---------------------------------------------------------------------------

  /** Bancas → exames → edições, com a contagem de questões publicadas. Aberto a todos (filtros). */
  async catalog() {
    const boards = await this.prisma.examBoard.findMany({
      orderBy: { shortName: 'asc' },
      include: {
        series: {
          orderBy: { name: 'asc' },
          include: {
            editions: {
              orderBy: [{ year: 'desc' }, { name: 'asc' }],
              select: { id: true, name: true, year: true, _count: { select: { questions: { where: { status: QuestionStatus.PUBLISHED, parentId: null } } } } },
            },
          },
        },
      },
    });
    return boards.map((board) => ({
      id: board.id,
      slug: board.slug,
      name: board.name,
      shortName: board.shortName,
      website: board.website,
      notes: board.notes,
      series: board.series.map((series) => ({
        id: series.id,
        slug: series.slug,
        name: series.name,
        examName: series.examName,
        description: series.description,
        editions: series.editions.map((e) => ({ id: e.id, name: e.name, year: e.year, publishedQuestions: e._count.questions })),
      })),
    }));
  }

  /** Edição com aplicações, fases e cadernos. */
  async edition(userId: string, examId: string) {
    await this.bankId(userId);
    const exam = await this.prisma.exam.findUnique({
      where: { id: examId },
      include: {
        series: { include: { board: true } },
        applications: {
          orderBy: [{ position: 'asc' }, { name: 'asc' }],
          include: { phases: { orderBy: [{ position: 'asc' }, { name: 'asc' }] } },
        },
        papers: {
          orderBy: [{ year: 'desc' }, { edition: 'asc' }],
          select: {
            id: true, year: true, edition: true, phaseId: true, bookletName: true, bookletColor: true, language: true,
            pdfUrl: true, status: true, gabaritoJson: true, _count: { select: { questions: true } },
          },
        },
        _count: { select: { questions: true } },
      },
    });
    if (!exam) throw new NotFoundException('Edição não encontrada.');
    const statusCounts = await this.prisma.question.groupBy({
      by: ['status'],
      where: { examId, parentId: null },
      _count: { _all: true },
    });
    return {
      id: exam.id,
      name: exam.name,
      year: exam.year,
      series: exam.series ? { id: exam.series.id, name: exam.series.name, board: { id: exam.series.board.id, shortName: exam.series.board.shortName } } : null,
      questionCount: exam._count.questions,
      statusCounts: Object.fromEntries(statusCounts.map((row) => [row.status, row._count._all])),
      applications: exam.applications.map((app) => ({
        id: app.id,
        name: app.name,
        position: app.position,
        phases: app.phases.map((phase) => ({ id: phase.id, name: phase.name, position: phase.position, date: phase.date })),
      })),
      papers: exam.papers.map(({ gabaritoJson, _count, ...paper }) => ({
        ...paper,
        hasAnswerKey: gabaritoJson !== null,
        questionCount: _count.questions,
      })),
    };
  }

  async createBoard(userId: string, dto: BoardDto) {
    await this.bankId(userId);
    return this.unique(() => this.prisma.examBoard.create({ data: this.clean(dto) }), 'Já existe uma banca com esse identificador.');
  }

  async updateBoard(userId: string, id: string, dto: Partial<BoardDto>) {
    await this.bankId(userId);
    return this.unique(() => this.prisma.examBoard.update({ where: { id }, data: this.clean(dto) }), 'Já existe uma banca com esse identificador.');
  }

  async createSeries(userId: string, dto: SeriesDto) {
    await this.bankId(userId);
    await this.mustExist(this.prisma.examBoard.findUnique({ where: { id: dto.boardId } }), 'Banca não encontrada.');
    return this.unique(() => this.prisma.examSeries.create({ data: this.clean(dto) }), 'Já existe um exame com esse identificador.');
  }

  async updateSeries(userId: string, id: string, dto: Partial<SeriesDto>) {
    await this.bankId(userId);
    return this.unique(() => this.prisma.examSeries.update({ where: { id }, data: this.clean(dto) }), 'Já existe um exame com esse identificador.');
  }

  async createEdition(userId: string, dto: EditionDto) {
    await this.bankId(userId);
    const series = await this.mustExist(this.prisma.examSeries.findUnique({ where: { id: dto.seriesId } }), 'Exame não encontrado.');
    // O ano tem campo próprio: o nome é o do exame ("FUVEST", não "FUVEST 2027"),
    // senão cada edição vira uma prova a mais no filtro do banco.
    const name = editionName(dto.name, series.examName, dto.year);
    const existing = await this.prisma.exam.findFirst({ where: { name, year: dto.year } });
    if (existing) {
      // Edição antiga com o mesmo nome: organiza dentro do exame em vez de duplicar.
      if (existing.seriesId && existing.seriesId !== series.id) throw new ConflictException('Essa edição já pertence a outro exame.');
      return this.prisma.exam.update({ where: { id: existing.id }, data: { seriesId: series.id } });
    }
    return this.prisma.exam.create({
      data: { name, year: dto.year, seriesId: series.id, institution: series.examName, description: dto.description?.trim() || null },
    });
  }

  async createApplication(userId: string, dto: ApplicationDto) {
    await this.bankId(userId);
    await this.mustExist(this.prisma.exam.findUnique({ where: { id: dto.examId } }), 'Edição não encontrada.');
    return this.unique(
      () => this.prisma.examApplication.create({ data: { examId: dto.examId, name: dto.name.trim(), position: dto.position ?? 0 } }),
      'Essa edição já tem uma aplicação com esse nome.',
    );
  }

  async createPhase(userId: string, dto: PhaseDto) {
    await this.bankId(userId);
    await this.mustExist(this.prisma.examApplication.findUnique({ where: { id: dto.applicationId } }), 'Aplicação não encontrada.');
    return this.unique(
      () =>
        this.prisma.examPhase.create({
          data: { applicationId: dto.applicationId, name: dto.name.trim(), position: dto.position ?? 0, date: dto.date ? new Date(dto.date) : null },
        }),
      'Essa aplicação já tem uma fase com esse nome.',
    );
  }

  /** Caderno ou prova de uma fase. */
  async createPaper(userId: string, dto: PaperDto) {
    await this.bankId(userId);
    const exam = await this.mustExist(this.prisma.exam.findUnique({ where: { id: dto.examId } }), 'Edição não encontrada.');
    if (!exam.year) throw new BadRequestException('Informe o ano da edição antes de cadastrar cadernos.');
    const phase = dto.phaseId
      ? await this.mustExist(
          this.prisma.examPhase.findFirst({ where: { id: dto.phaseId, application: { examId: exam.id } }, include: { application: true } }),
          'Fase não encontrada nesta edição.',
        )
      : null;
    const edition = paperEditionKey([
      phase && phase.application.name !== 'Regular' ? phase.application.name : null,
      phase?.name,
      dto.bookletName,
      dto.bookletColor,
      dto.language,
    ]);
    return this.unique(
      () =>
        this.prisma.examPaper.create({
          data: {
            examId: exam.id,
            year: exam.year!,
            edition,
            phaseId: phase?.id ?? null,
            bookletName: dto.bookletName?.trim() || null,
            bookletColor: dto.bookletColor?.trim() || null,
            language: dto.language?.trim() || null,
            pdfUrl: dto.pdfUrl?.trim() || null,
          },
        }),
      'Essa edição já tem um caderno com essa fase, nome, cor e língua.',
    );
  }

  /**
   * Gabarito oficial de um caderno de múltipla escolha. Grava no caderno e
   * confere as questões ligadas a ele: igual → gabarito OFICIAL; diferente
   * ou anulada → CONTESTADO, para revisão. Nada é trocado sozinho: só a
   * questão ainda sem resposta (lida do PDF) recebe a alternativa oficial.
   */
  async applyAnswerKey(userId: string, paperId: string, dto: OfficialAnswerKeyDto) {
    await this.bankId(userId);
    const paper = await this.mustExist(
      this.prisma.examPaper.findUnique({
        where: { id: paperId },
        include: { questions: { include: { question: { include: { alternatives: true } } } } },
      }),
      'Caderno não encontrado.',
    );
    const key: Record<string, number | null> = {};
    const invalid: string[] = [];
    for (const [rawNumber, rawAnswer] of Object.entries(dto.answers ?? {})) {
      const number = Number(rawNumber);
      const parsed = parseOfficialAnswer(rawAnswer);
      if (!Number.isInteger(number) || number < 1 || parsed === null) {
        invalid.push(rawNumber);
        continue;
      }
      key[String(number)] = parsed === 'ANNULLED' ? null : parsed;
    }
    if (invalid.length) throw new BadRequestException(`Respostas inválidas nas questões: ${invalid.slice(0, 20).join(', ')}.`);
    if (!Object.keys(key).length) throw new BadRequestException('O gabarito está vazio.');

    const report = { saved: Object.keys(key).length, confirmed: [] as number[], filled: [] as number[], disputed: [] as number[], annulled: [] as number[], withoutQuestion: [] as number[] };
    const linked = new Map(paper.questions.map((link) => [link.number, link.question]));
    await this.prisma.$transaction(async (tx) => {
      const previous = (paper.gabaritoJson ?? {}) as Record<string, number | null>;
      await tx.examPaper.update({ where: { id: paper.id }, data: { gabaritoJson: { ...previous, ...key } } });
      for (const [numberText, position] of Object.entries(key)) {
        const number = Number(numberText);
        const question = linked.get(number);
        if (!question) {
          report.withoutQuestion.push(number);
          continue;
        }
        if (question.type !== QuestionType.MULTIPLE_CHOICE) continue;
        const correct = question.alternatives.find((a) => a.isCorrect)?.position ?? null;
        // Questão lida do PDF ainda sem resposta: o gabarito oficial preenche (não é troca).
        if (correct === null && position !== null && question.alternatives.some((a) => a.position === position)) {
          await tx.questionAlternative.updateMany({ where: { questionId: question.id, position }, data: { isCorrect: true } });
          await tx.question.update({ where: { id: question.id }, data: { answerStatus: QuestionAnswerStatus.OFFICIAL } });
          await this.revision(tx, question.id, userId, QuestionRevisionAction.ANSWER_CHANGED, { correct: { from: null, to: position } }, `Resposta preenchida pelo gabarito oficial: ${String.fromCharCode(64 + position)}.`);
          report.confirmed.push(number);
          report.filled.push(number);
          continue;
        }
        const next = position === null ? QuestionAnswerStatus.DISPUTED : correct === position ? QuestionAnswerStatus.OFFICIAL : QuestionAnswerStatus.DISPUTED;
        if (position === null) report.annulled.push(number);
        else if (next === QuestionAnswerStatus.OFFICIAL) report.confirmed.push(number);
        else report.disputed.push(number);
        if (question.answerStatus === next) continue;
        await tx.question.update({ where: { id: question.id }, data: { answerStatus: next } });
        await this.revision(tx, question.id, userId, QuestionRevisionAction.ANSWER_CHANGED, { answerStatus: { from: question.answerStatus, to: next } },
          position === null ? 'Questão anulada no gabarito oficial.' : next === QuestionAnswerStatus.DISPUTED ? `Gabarito oficial marca ${String.fromCharCode(64 + position)}; o cadastro marca ${correct ? String.fromCharCode(64 + correct) : 'nenhuma'}.` : 'Conferida com o gabarito oficial.');
      }
      // Caderno inteiro (90 questões no ENEM) são ~200 escritas: os 5 s padrão
      // não bastam com o banco remoto. Tudo ou nada continua valendo.
    }, ANSWER_KEY_TX_OPTIONS);
    return report;
  }

  // ---------------------------------------------------------------------------
  // Questões
  // ---------------------------------------------------------------------------

  /** Cadastro manual. Nasce como rascunho e só chega ao aluno depois de aprovada. */
  async createQuestion(userId: string, dto: BankQuestionDto): Promise<QuestionResponseDto> {
    const bankId = await this.bankId(userId);
    const id = await this.prisma.$transaction((tx) => this.insertQuestion(tx, userId, bankId, dto, QuestionRevisionAction.CREATED));
    return this.questions.findById(userId, id, true);
  }

  /** Lote estruturado (JSON) para a mesma edição/caderno. Cada item entra como rascunho; erros não param o lote. */
  async importBatch(userId: string, dto: BankImportDto) {
    const bankId = await this.bankId(userId);
    const created: string[] = [];
    const errors: { index: number; message: string }[] = [];
    for (const [index, item] of dto.questions.entries()) {
      try {
        created.push(await this.prisma.$transaction((tx) => this.insertQuestion(tx, userId, bankId, item, QuestionRevisionAction.IMPORTED)));
      } catch (error) {
        errors.push({ index, message: error instanceof Error ? error.message : 'Erro desconhecido.' });
      }
    }
    return { created: created.length, ids: created, errors };
  }

  async updateQuestion(userId: string, id: string, dto: Partial<BankQuestionDto>): Promise<QuestionResponseDto> {
    const bankId = await this.bankId(userId);
    await this.updateInWorkspace(userId, id, bankId, dto);
    return this.questions.findById(userId, id, true);
  }

  /**
   * Edição de uma questão de um espaço (banco ou acervo pessoal). Quem chama
   * confere a permissão; `answerOptional` vale para o acervo pessoal.
   */
  async updateInWorkspace(userId: string, id: string, workspaceId: string, dto: Partial<BankQuestionDto>, options: { answerOptional?: boolean; allowTypeChange?: boolean } = {}): Promise<void> {
    const current = await this.prisma.question.findFirst({ where: { id, workspaceId, parentId: null }, include: EDITOR_INCLUDE });
    if (!current) throw new NotFoundException('Questão não encontrada.');
    const type = dto.type ?? current.type;
    if (type !== current.type && current.status === QuestionStatus.PUBLISHED && !options.allowTypeChange) {
      throw new BadRequestException('Para trocar o formato, tire a questão de publicação (volte para revisão).');
    }

    await this.prisma.$transaction(async (tx) => {
      const data: Prisma.QuestionUncheckedUpdateInput = {};
      const after: Record<string, unknown> = {};
      const set = (field: string, value: unknown) => {
        (data as Record<string, unknown>)[field] = value;
        after[field] = value;
      };
      if (dto.type !== undefined) set('type', dto.type);
      if (dto.subjectId !== undefined || dto.subject !== undefined || dto.topicId !== undefined || dto.topic !== undefined) {
        const c = await this.classify(tx, { ...dto, subjectId: dto.subjectId ?? (dto.subject === undefined ? current.subjectId ?? undefined : undefined), subject: dto.subject ?? current.subject });
        set('subject', c.subject);
        set('subjectId', c.subjectId);
        set('topic', c.topic);
        set('topicId', c.topicId);
      }
      if (dto.examId !== undefined) {
        const edition = await this.editionInfo(tx, dto.examId);
        set('examId', edition.id);
        set('exam', edition.exam);
        set('year', edition.year);
      }
      if (dto.difficulty !== undefined) set('difficulty', dto.difficulty);
      if (dto.examNumber !== undefined) set('examNumber', dto.examNumber);
      if (dto.stem !== undefined) set('stem', dto.stem.trim());
      if (dto.explanation !== undefined) set('explanation', dto.explanation.trim() || null);
      if (dto.sourceType !== undefined) set('sourceType', dto.sourceType);
      if (dto.sourceName !== undefined) set('sourceName', dto.sourceName.trim() || 'Lumina');
      if (dto.sourceUrl !== undefined) set('sourceUrl', dto.sourceUrl.trim() || null);
      if (dto.license !== undefined) set('license', dto.license.trim() || null);
      if (dto.answerStatus !== undefined) set('answerStatus', dto.answerStatus);

      const answerBefore = answerSignature(current);
      if (type === QuestionType.MULTIPLE_CHOICE) {
        if (dto.alternatives !== undefined) {
          this.checkAlternatives(dto.alternatives);
          await tx.questionAlternative.deleteMany({ where: { questionId: id } });
          await tx.questionAlternative.createMany({ data: this.alternatives(dto.alternatives).map((a) => ({ ...a, questionId: id })) });
        }
        if (type !== current.type) data.answerData = Prisma.DbNull;
      } else {
        if (type !== current.type) await tx.questionAlternative.deleteMany({ where: { questionId: id } });
        if (dto.answerData !== undefined) data.answerData = this.answerData(type, dto.answerData, options.answerOptional) ?? Prisma.DbNull;
      }
      if (type === QuestionType.COMPOSITE && dto.parts !== undefined) {
        await this.syncParts(tx, userId, current, dto.parts, options.answerOptional);
      }

      const merged = { ...current, ...after };
      data.contentHash = this.hash(merged.stem as string, dto.alternatives ?? current.alternatives, merged.subject as string, merged.topic as string, merged.year as number | null);
      await tx.question.update({ where: { id }, data });

      if (dto.paperId !== undefined || dto.examNumber !== undefined || dto.pageNumber !== undefined) {
        const link = current.examPaperQuestions[0];
        const paperId = dto.paperId ?? link?.paperId;
        if (paperId) await this.linkPaper(tx, id, paperId, (merged.examId as string | null) ?? null, dto.examNumber ?? link?.number ?? current.examNumber, dto.pageNumber ?? link?.pageNumber ?? 1, link?.id);
      }

      const changes = diffFields(current, after);
      if (Object.keys(changes).length) await this.revision(tx, id, userId, QuestionRevisionAction.UPDATED, changes);
      const updated = await tx.question.findUniqueOrThrow({ where: { id }, include: { alternatives: { orderBy: { position: 'asc' } } } });
      if (answerSignature(updated) !== answerBefore) {
        await this.revision(tx, id, userId, QuestionRevisionAction.ANSWER_CHANGED, { answer: { from: 'anterior', to: 'novo' } }, 'Gabarito alterado no editor.');
      }
    });
  }

  /** Envia para revisão, aprova (publica), rejeita (com motivo), arquiva ou volta a rascunho. */
  async changeStatus(userId: string, id: string, dto: StatusChangeDto): Promise<QuestionResponseDto> {
    const bankId = await this.bankId(userId);
    const question = await this.prisma.question.findFirst({ where: { id, workspaceId: bankId, parentId: null }, include: EDITOR_INCLUDE });
    if (!question) throw new NotFoundException('Questão não encontrada no banco.');
    try {
      assertTransition(question.status, dto.status, dto.note);
    } catch (error) {
      if (error instanceof BankRuleError) throw new BadRequestException(error.message);
      throw error;
    }
    if (dto.status === QuestionStatus.PUBLISHED) {
      const parts = question.parts.filter((p) => p.status !== QuestionStatus.ARCHIVED);
      const problems = [...publishProblems({ ...question, parts }), ...figureMarkerProblems({ ...question, parts })];
      if (problems.length) throw new BadRequestException(`Ainda não dá para publicar: ${problems.join(' ')}`);
    }
    // Contribuição de aluno em análise: a decisão do revisor vale para ela também.
    const contribution = await this.prisma.questionContribution.findFirst({
      where: { bankQuestionId: id, status: ContributionStatus.PENDING_REVIEW },
      select: { id: true, userId: true, questionId: true },
    });
    const contributionStatus = contribution ? contributionOutcome(dto.status) : null;
    if (contribution && dto.status === QuestionStatus.PUBLISHED && !dto.rightsChecked) {
      throw new BadRequestException('Contribuição de aluno: confirme que conferiu os direitos de publicação antes de aprovar.');
    }
    if (contributionStatus === ContributionStatus.NEEDS_CORRECTION && !dto.note?.trim()) {
      throw new BadRequestException('Explique ao aluno o que precisa ser corrigido.');
    }
    const now = new Date();
    const reviewed = dto.status === QuestionStatus.PUBLISHED || dto.status === QuestionStatus.REJECTED;
    await this.prisma.$transaction(async (tx) => {
      await tx.question.update({
        where: { id },
        data: {
          status: dto.status,
          ...(reviewed ? { reviewedById: userId, reviewedAt: now, reviewNote: dto.note?.trim() || null } : {}),
          ...(dto.status === QuestionStatus.PUBLISHED ? { publishedAt: now } : {}),
        },
      });
      // Os subitens acompanham a questão-mãe (menos os arquivados).
      await tx.question.updateMany({
        where: { parentId: id, status: { not: QuestionStatus.ARCHIVED } },
        data: { status: dto.status, ...(dto.status === QuestionStatus.PUBLISHED ? { publishedAt: now } : {}) },
      });
      await this.revision(tx, id, userId, QuestionRevisionAction.STATUS_CHANGED, { status: { from: question.status, to: dto.status } }, dto.note?.trim() || null);
      if (contribution && contributionStatus) {
        await tx.questionContribution.update({
          where: { id: contribution.id },
          data: { status: contributionStatus, reviewerId: userId, reviewedAt: now, reviewNote: dto.note?.trim() || null },
        });
      }
    });
    if (contribution && contributionStatus) {
      const title = {
        APPROVED: 'Sua questão foi aprovada e publicada no banco da LUMINA',
        REJECTED: 'Sua questão não foi aprovada para o banco compartilhado',
        NEEDS_CORRECTION: 'Sua questão precisa de correção antes de ser publicada',
      }[contributionStatus as 'APPROVED' | 'REJECTED' | 'NEEDS_CORRECTION'];
      if (title) await this.notifications?.notify([contribution.userId], { kind: 'QUESTION_CONTRIBUTION', title, body: dto.note?.trim() || null, link: `/app/capturar-questao/acervo/${contribution.questionId}` });
    }
    return this.questions.findById(userId, id, true);
  }

  /** Grupos de possíveis duplicatas: mesmo conteúdo, ou mesma edição e número. */
  async duplicates(userId: string) {
    const bankId = await this.bankId(userId);
    const base = { workspaceId: bankId, parentId: null, status: { not: QuestionStatus.ARCHIVED } } satisfies Prisma.QuestionWhereInput;
    const [byHash, byNumber] = await Promise.all([
      this.prisma.question.groupBy({ by: ['contentHash'], where: { ...base, contentHash: { not: null } }, _count: { _all: true }, having: { contentHash: { _count: { gt: 1 } } }, orderBy: { contentHash: 'asc' }, take: 50 }),
      this.prisma.question.groupBy({ by: ['examId', 'examNumber'], where: { ...base, examId: { not: null }, examNumber: { not: null } }, _count: { _all: true }, having: { examId: { _count: { gt: 1 } } }, orderBy: [{ examId: 'asc' }, { examNumber: 'asc' }], take: 50 }),
    ]);
    const select = { id: true, stem: true, exam: true, year: true, examNumber: true, status: true, type: true, sourceType: true, createdAt: true, _count: { select: { attempts: true } } } as const;
    const groups: { reason: 'CONTENT' | 'NUMBER'; questions: unknown[] }[] = [];
    for (const row of byHash) {
      groups.push({ reason: 'CONTENT', questions: await this.prisma.question.findMany({ where: { ...base, contentHash: row.contentHash }, select, orderBy: { createdAt: 'asc' } }) });
    }
    const seen = new Set(groups.flatMap((g) => (g.questions as { id: string }[]).map((q) => q.id)));
    for (const row of byNumber) {
      const questions = await this.prisma.question.findMany({ where: { ...base, examId: row.examId, examNumber: row.examNumber }, select, orderBy: { createdAt: 'asc' } });
      if (questions.every((q) => seen.has(q.id))) continue;
      groups.push({ reason: 'NUMBER', questions });
    }
    return groups;
  }

  /** Mescla: a cópia é arquivada apontando para a que fica. As respostas antigas continuam no histórico. */
  async merge(userId: string, id: string, dto: MergeDto) {
    const bankId = await this.bankId(userId);
    if (id === dto.keepId) throw new BadRequestException('Escolha outra questão para manter.');
    const [copy, keep] = await Promise.all([
      this.prisma.question.findFirst({ where: { id, workspaceId: bankId, parentId: null } }),
      this.prisma.question.findFirst({ where: { id: dto.keepId, workspaceId: bankId, parentId: null } }),
    ]);
    if (!copy || !keep) throw new NotFoundException('Questão não encontrada no banco.');
    if (keep.status === QuestionStatus.ARCHIVED) throw new BadRequestException('A questão que fica não pode estar arquivada.');
    await this.prisma.$transaction(async (tx) => {
      await tx.question.update({ where: { id }, data: { status: QuestionStatus.ARCHIVED, duplicateOfId: keep.id } });
      await tx.question.updateMany({ where: { parentId: id }, data: { status: QuestionStatus.ARCHIVED } });
      await this.revision(tx, id, userId, QuestionRevisionAction.MERGED, { status: { from: copy.status, to: QuestionStatus.ARCHIVED }, duplicateOf: { from: null, to: keep.id } }, 'Arquivada como duplicata.');
      await this.revision(tx, keep.id, userId, QuestionRevisionAction.MERGED, { absorbed: { from: null, to: copy.id } }, 'Duplicata mesclada nesta questão.');
    });
    return { archived: id, kept: keep.id };
  }

  async revisions(userId: string, id: string) {
    const bankId = await this.bankId(userId);
    const question = await this.prisma.question.findFirst({ where: { id, workspaceId: bankId }, select: { id: true } });
    if (!question) throw new NotFoundException('Questão não encontrada no banco.');
    const rows = await this.prisma.questionRevision.findMany({
      where: { questionId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { author: { select: { id: true, profile: { select: { firstName: true, lastName: true } } } } },
    });
    return rows.map((row) => ({
      id: row.id,
      action: row.action,
      changes: row.changes,
      note: row.note,
      createdAt: row.createdAt,
      author: row.author ? { id: row.author.id, name: [row.author.profile?.firstName, row.author.profile?.lastName].filter(Boolean).join(' ') || 'Equipe' } : null,
    }));
  }

  async addAsset(userId: string, questionId: string, dto: AssetUploadDto) {
    const bankId = await this.bankId(userId);
    const question = await this.prisma.question.findFirst({ where: { id: questionId, workspaceId: bankId }, select: { id: true, _count: { select: { assets: true } } } });
    if (!question) throw new NotFoundException('Questão não encontrada no banco.');
    if (question._count.assets >= 20) throw new BadRequestException('Limite de 20 imagens por questão.');
    const data = Buffer.from(dto.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    if (!data.length) throw new BadRequestException('Imagem vazia.');
    if (data.length > MAX_ASSET_BYTES) throw new BadRequestException('A imagem passa de 2 MB.');
    if (!matchesMime(data, dto.mimeType)) throw new BadRequestException('O arquivo não é a imagem informada.');
    const asset = await this.prisma.questionAsset.create({
      data: { questionId, mimeType: dto.mimeType, sizeBytes: data.length, data, alt: dto.alt?.trim() ?? '' },
      select: { id: true, alt: true, mimeType: true, sizeBytes: true },
    });
    return { ...asset, url: `/questions/${questionId}/assets/${asset.id}`, markdown: `![${asset.alt}](asset:${asset.id})` };
  }

  async removeAsset(userId: string, questionId: string, assetId: string) {
    const bankId = await this.bankId(userId);
    const removed = await this.prisma.questionAsset.deleteMany({ where: { id: assetId, questionId, question: { workspaceId: bankId } } });
    if (!removed.count) throw new NotFoundException('Imagem não encontrada.');
  }

  /** Painel: quantas questões em cada situação, formato e gabarito. */
  async summary(userId: string) {
    const bankId = await this.bankId(userId);
    const where = { workspaceId: bankId, parentId: null } satisfies Prisma.QuestionWhereInput;
    const [byStatus, byType, byAnswer, bySource] = await Promise.all([
      this.prisma.question.groupBy({ by: ['status'], where, _count: { _all: true } }),
      this.prisma.question.groupBy({ by: ['type'], where, _count: { _all: true } }),
      this.prisma.question.groupBy({ by: ['answerStatus'], where, _count: { _all: true } }),
      this.prisma.question.groupBy({ by: ['sourceType'], where, _count: { _all: true } }),
    ]);
    const count = <K extends string>(rows: ({ _count: { _all: number } } & Record<string, unknown>)[], key: K) =>
      Object.fromEntries(rows.map((row) => [row[key] as string, row._count._all]));
    return {
      workspaceId: bankId,
      byStatus: count(byStatus, 'status'),
      byType: count(byType, 'type'),
      byAnswerStatus: count(byAnswer, 'answerStatus'),
      bySourceType: count(bySource, 'sourceType'),
    };
  }

  // ---------------------------------------------------------------------------
  // Internos
  // ---------------------------------------------------------------------------

  /** Banco central, conferindo se o usuário pode gerenciá-lo. */
  async bankId(userId: string): Promise<string> {
    const bank = await this.access.getBankWorkspace();
    if (!bank) throw new NotFoundException('Banco central de questões não encontrado.');
    await this.access.assertCanManage(userId, bank.id);
    return bank.id;
  }

  /**
   * Grava uma questão nova num espaço (banco central ou acervo pessoal). Quem
   * chama confere a permissão. `options` ajusta o que a Captura Inteligente
   * precisa: situação, origem e gabarito opcional (o aluno pode não saber).
   */
  async insertQuestion(tx: Tx, userId: string, bankId: string, dto: BankQuestionDto, action: QuestionRevisionAction, options: WriteOptions = {}): Promise<string> {
    const classification = await this.classify(tx, dto);
    const edition = dto.examId ? await this.editionInfo(tx, dto.examId) : null;
    const isMc = dto.type === QuestionType.MULTIPLE_CHOICE;
    if (isMc) this.checkAlternatives(dto.alternatives ?? []);
    else if (dto.alternatives?.length) throw new BadRequestException('Só a múltipla escolha tem alternativas.');
    if (dto.type === QuestionType.COMPOSITE && !dto.parts?.length) throw new BadRequestException('Cadastre ao menos um subitem.');
    if (dto.type !== QuestionType.COMPOSITE && dto.parts?.length) throw new BadRequestException('Só a questão com subitens tem subitens.');
    const answerData = isMc ? null : this.answerData(dto.type, dto.answerData, options.answerOptional);
    const sourceType = options.sourceType ?? dto.sourceType ?? (edition ? QuestionSourceType.OFFICIAL : QuestionSourceType.AUTHORED);
    const year = edition?.year ?? null;

    const question = await tx.question.create({
      data: {
        workspaceId: bankId,
        createdBy: userId,
        type: dto.type,
        status: options.status ?? QuestionStatus.DRAFT,
        answerStatus: dto.answerStatus ?? QuestionAnswerStatus.UNVERIFIED,
        answerData: answerData ?? Prisma.DbNull,
        sourceType,
        sourceName: options.sourceName ?? (dto.sourceName?.trim() || edition?.exam || 'Lumina'),
        sourceId: options.sourceId ?? null,
        sourceUrl: dto.sourceUrl?.trim() || null,
        license: options.license ?? (dto.license?.trim() || null),
        metadata: options.metadata ?? Prisma.DbNull,
        contentHash: this.hash(dto.stem, dto.alternatives ?? [], classification.subject, classification.topic, year),
        subject: classification.subject,
        subjectId: classification.subjectId,
        topic: classification.topic,
        topicId: classification.topicId,
        difficulty: dto.difficulty,
        exam: edition?.exam ?? '',
        examId: edition?.id ?? null,
        year,
        examNumber: dto.examNumber ?? null,
        stem: dto.stem.trim(),
        explanation: dto.explanation?.trim() || null,
        alternatives: isMc ? { create: this.alternatives(dto.alternatives ?? []) } : undefined,
      },
    });
    if (dto.parts?.length) {
      await this.syncParts(tx, userId, { ...question, parts: [] }, dto.parts, options.answerOptional);
    }
    if (dto.paperId) {
      if (!dto.examNumber) throw new BadRequestException('Informe o número da questão no caderno.');
      await this.linkPaper(tx, question.id, dto.paperId, edition?.id ?? null, dto.examNumber, dto.pageNumber ?? 1);
    }
    await this.revision(tx, question.id, userId, action, null, options.note ?? (action === QuestionRevisionAction.IMPORTED ? 'Importada em lote.' : 'Cadastro manual.'));
    return question.id;
  }

  /** Subitens por rótulo: atualiza os que existem, cria os novos e arquiva os que saíram. */
  private async syncParts(
    tx: Tx,
    userId: string,
    parent: { id: string; workspaceId: string; subject: string; subjectId: string | null; topic: string; topicId: string | null; difficulty: Prisma.QuestionCreateManyInput['difficulty']; exam: string; examId: string | null; year: number | null; examNumber: number | null; sourceType: QuestionSourceType; sourceName: string; status: QuestionStatus; parts: { id: string; partLabel: string | null; status: QuestionStatus }[] },
    parts: BankPartDto[],
    answerOptional = false,
  ) {
    const labels = parts.map((p) => p.partLabel.toLowerCase());
    if (new Set(labels).size !== labels.length) throw new BadRequestException('Há subitens com o mesmo rótulo.');
    const existing = new Map(parent.parts.map((p) => [(p.partLabel ?? '').toLowerCase(), p]));
    for (const part of parts) {
      const label = part.partLabel.toLowerCase();
      const isMc = part.type === QuestionType.MULTIPLE_CHOICE;
      if (isMc) this.checkAlternatives(part.alternatives ?? []);
      const answerData = isMc ? null : this.answerData(part.type, part.answerData, answerOptional);
      const fields = {
        type: part.type,
        stem: part.stem.trim(),
        explanation: part.explanation?.trim() || null,
        answerData: answerData ?? Prisma.DbNull,
      };
      const current = existing.get(label);
      if (current) {
        await tx.question.update({ where: { id: current.id }, data: { ...fields, status: current.status === QuestionStatus.ARCHIVED ? parent.status : current.status } });
        await tx.questionAlternative.deleteMany({ where: { questionId: current.id } });
        if (isMc) await tx.questionAlternative.createMany({ data: this.alternatives(part.alternatives ?? []).map((a) => ({ ...a, questionId: current.id })) });
      } else {
        await tx.question.create({
          data: {
            ...fields,
            workspaceId: parent.workspaceId,
            createdBy: userId,
            parentId: parent.id,
            partLabel: label,
            status: parent.status,
            subject: parent.subject,
            subjectId: parent.subjectId,
            topic: parent.topic,
            topicId: parent.topicId,
            difficulty: parent.difficulty,
            exam: parent.exam,
            examId: parent.examId,
            year: parent.year,
            examNumber: parent.examNumber,
            sourceType: parent.sourceType,
            sourceName: parent.sourceName,
            alternatives: isMc ? { create: this.alternatives(part.alternatives ?? []) } : undefined,
          },
        });
      }
    }
    const removed = parent.parts.filter((p) => !labels.includes((p.partLabel ?? '').toLowerCase()) && p.status !== QuestionStatus.ARCHIVED);
    if (removed.length) {
      // Arquiva em vez de apagar: as respostas dos alunos continuam no histórico.
      await tx.question.updateMany({ where: { id: { in: removed.map((p) => p.id) } }, data: { status: QuestionStatus.ARCHIVED } });
    }
  }

  private async linkPaper(tx: Tx, questionId: string, paperId: string, examId: string | null, number: number | null, pageNumber: number, linkId?: string) {
    if (!number) throw new BadRequestException('Informe o número da questão no caderno.');
    const paper = await tx.examPaper.findUnique({ where: { id: paperId }, select: { id: true, examId: true } });
    if (!paper) throw new BadRequestException('Caderno não encontrado.');
    if (examId && paper.examId !== examId) throw new BadRequestException('O caderno é de outra edição.');
    const taken = await tx.examPaperQuestion.findUnique({ where: { paperId_number: { paperId, number } } });
    if (taken && taken.questionId !== questionId) throw new ConflictException(`O caderno já tem uma questão ${number}.`);
    if (linkId) await tx.examPaperQuestion.update({ where: { id: linkId }, data: { paperId, number, pageNumber } });
    else if (!taken) await tx.examPaperQuestion.create({ data: { paperId, questionId, number, pageNumber } });
  }

  private async classify(tx: Tx, dto: Pick<Partial<BankQuestionDto>, 'subject' | 'subjectId' | 'topic' | 'topicId'>) {
    let subjectId: string | null = null;
    let subject = '';
    if (dto.subjectId) {
      const record = await this.subjects.findById(dto.subjectId, tx);
      if (!record) throw new BadRequestException('Disciplina não encontrada.');
      subjectId = record.id;
      subject = record.name;
    } else if (dto.subject?.trim()) {
      const record = await this.subjects.upsertByName(dto.subject.trim(), tx);
      subjectId = record.id;
      subject = record.name;
    } else {
      throw new BadRequestException('Informe a disciplina.');
    }
    let topicId: string | null = null;
    let topic = '';
    if (dto.topicId) {
      const record = await this.subjects.findTopicById(dto.topicId, tx);
      if (!record || record.subjectId !== subjectId) throw new BadRequestException('Assunto não encontrado ou de outra disciplina.');
      topicId = record.id;
      topic = record.name;
    } else if (dto.topic?.trim()) {
      const record = await this.subjects.upsertTopic(subjectId, dto.topic.trim(), tx);
      topicId = record.id;
      topic = record.name;
    }
    return { subject, subjectId, topic, topicId };
  }

  private async editionInfo(tx: Tx, examId: string) {
    const exam = await tx.exam.findUnique({ where: { id: examId }, include: { series: { select: { examName: true } } } });
    if (!exam) throw new BadRequestException('Edição não encontrada.');
    return { id: exam.id, exam: exam.series?.examName ?? exam.name, year: exam.year };
  }

  private answerData(type: QuestionType, raw: unknown, optional = false): Prisma.InputJsonValue | null {
    if (raw === undefined && (type === QuestionType.MULTIPLE_CHOICE || type === QuestionType.COMPOSITE)) return null;
    // No acervo pessoal o gabarito é opcional: sem ele, a questão fica sem correção automática.
    if (optional && (raw === undefined || raw === null || (typeof raw === 'object' && !Object.keys(raw as object).length))) return null;
    try {
      const parsed = parseAnswerData(type, raw ?? {});
      if (!parsed) return null;
      const { kind: _kind, ...rest } = parsed;
      return rest as Prisma.InputJsonValue;
    } catch (error) {
      if (error instanceof AnswerDataError) throw new BadRequestException(error.message);
      throw error;
    }
  }

  private checkAlternatives(alternatives: { text: string; isCorrect: boolean }[]) {
    if (alternatives.length < 2 || alternatives.length > 6) throw new BadRequestException('A múltipla escolha precisa de 2 a 6 alternativas.');
    if (alternatives.filter((a) => a.isCorrect).length > 1) throw new BadRequestException('Marque só uma alternativa correta.');
  }

  private alternatives(list: { text: string; isCorrect: boolean; explanation?: string | null }[]) {
    return list.map((a, index) => ({ text: a.text.trim(), isCorrect: a.isCorrect, explanation: a.explanation?.trim() || null, position: index + 1 }));
  }

  private hash(stem: string, alternatives: { text: string }[], subject: string, topic: string, year: number | null) {
    return this.deduplicator.computeContentHash({ stem, alternatives, subject, topic, year } as unknown as NormalizedQuestion);
  }

  private revision(tx: Tx, questionId: string, authorId: string, action: QuestionRevisionAction, changes: object | null, note: string | null = null) {
    return tx.questionRevision.create({
      data: { questionId, authorId, action, changes: changes ? (changes as Prisma.InputJsonValue) : Prisma.DbNull, note },
    });
  }

  private clean<T extends object>(dto: T): T {
    return Object.fromEntries(Object.entries(dto).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v])) as T;
  }

  private async mustExist<T>(promise: Promise<T | null>, message: string): Promise<T> {
    const value = await promise;
    if (!value) throw new NotFoundException(message);
    return value;
  }

  private async unique<T>(fn: () => Promise<T>, message: string): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw new ConflictException(message);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') throw new NotFoundException('Registro não encontrado.');
      throw error;
    }
  }
}

/** Confere a assinatura do arquivo: o tipo informado não basta. */
export function matchesMime(data: Buffer, mimeType: string): boolean {
  const head = data.subarray(0, 12);
  switch (mimeType) {
    case 'image/png':
      return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/jpeg':
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case 'image/gif':
      return head.subarray(0, 4).toString('ascii') === 'GIF8';
    case 'image/webp':
      return head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'WEBP';
    default:
      return false;
  }
}
