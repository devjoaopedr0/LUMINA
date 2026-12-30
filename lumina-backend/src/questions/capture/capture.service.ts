import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ContributionStatus,
  PlanFeature,
  Prisma,
  QuestionRevisionAction,
  QuestionScanStatus,
  QuestionSourceType,
  QuestionStatus,
  QuestionType,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { withAiOperation } from '../../ai/ai-usage';
import { AiService } from '../../ai/ai.service';
import { runInBackground } from '../../common/serverless';
import { SharedLimitsService } from '../../common/shared-limits.service';
import { PrismaService } from '../../database/prisma.service';
import { PlanUsageService } from '../../plans/plan-usage.service';
import { StorageService } from '../../storage/storage.service';
import { BankQuestionDto } from '../exam-bank/exam-bank.dto';
import { publishProblems } from '../exam-bank/exam-bank.rules';
import { ExamBankService } from '../exam-bank/exam-bank.service';
import { QuestionAccessService } from '../question-access.service';
import { QuestionsService } from '../questions.service';
import { rankDuplicates, searchTerms, textHash, type DuplicateCandidate, type DuplicateMatch } from './capture-duplicates';
import { captureImageKey, CaptureImageError, checkCaptureImage, extensionOf, type CaptureMime } from './capture-images';
import { checkPublication, describeSource, institutionOf, licenseFor, type SourceDeclaration } from './capture-rights';
import {
  CAPTURE_PROMPT,
  CAPTURE_PROMPT_VERSION,
  CAPTURE_SYSTEM,
  CaptureNotReadableError,
  CaptureSchemaError,
  MAX_CAPTURE_PAGES,
  parseCaptureReading,
  stemMarkdown,
  type CaptureReading,
} from './question-capture-schema';
import type { CaptureImageDto, ContentReportDto, FigureUploadDto, PublicationRequestDto, SaveCaptureDto, UpdatePrivateQuestionDto } from './capture.dto';

/** Leituras por captura (cada uma é uma chamada de visão paga). */
export const MAX_READ_ATTEMPTS = 3;
/** Leitura em andamento há mais que isto é tida como perdida e pode recomeçar. */
export const STALE_PROCESSING_MS = 3 * 60_000;
/** Capturas novas por hora e capturas abertas (não salvas) por aluno. */
const CAPTURES_PER_HOUR = 30;
const MAX_OPEN_CAPTURES = 20;
/** Capturas não salvas são apagadas (com as fotos) depois de 30 dias. */
export const CAPTURE_RETENTION_DAYS = 30;
const CONTRIBUTIONS_PER_DAY = 10;
const REPORTS_PER_DAY = 20;
const MAX_FIGURES = 20;

const CAPTURE_SOURCE = 'capture:';
const PROVIDER_FAILURE = 'O reconhecimento falhou. Tente de novo em instantes; se continuar, digite a questão.';

type Tx = Prisma.TransactionClient;

interface CaptureMetadata {
  captureId: string;
  declaration: SourceDeclaration | null;
  description: string | null;
  reading: { confidence: number | null; inferred: string[]; model: string | null } | null;
}

const captureInclude = {
  images: { orderBy: { pageOrder: 'asc' } },
  processing: { include: { result: { select: { questionId: true } } } },
} satisfies Prisma.QuestionScanUploadInclude;
type CaptureRecord = Prisma.QuestionScanUploadGetPayload<{ include: typeof captureInclude }>;

const privateInclude = {
  alternatives: { orderBy: { position: 'asc' } },
  parts: { where: { status: { notIn: [QuestionStatus.ARCHIVED, QuestionStatus.REJECTED] } }, orderBy: { partLabel: 'asc' }, include: { alternatives: { orderBy: { position: 'asc' } } } },
  assets: { orderBy: [{ kind: 'asc' }, { position: 'asc' }], select: { id: true, kind: true, position: true, mimeType: true, sizeBytes: true, storageKey: true, data: true, alt: true } },
  contributions: { orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.QuestionInclude;
type PrivateQuestion = Prisma.QuestionGetPayload<{ include: typeof privateInclude }>;

export type PublicationStatus = 'PRIVATE' | ContributionStatus;

/**
 * Captura Inteligente de Questões (docs/CAPTURA_INTELIGENTE.md).
 *
 * Fotografar → reconhecer → conferir → salvar → resolver ou compartilhar.
 * Reaproveita as tabelas do scanner de questões (captura = question_scan_uploads,
 * leitura = question_scan_processings, salvamento = question_scan_results), o
 * acervo pessoal (workspace pessoal), o editor de formatos do Banco
 * Multibancas e a revisão dele para o que vai ao banco compartilhado.
 */
@Injectable()
export class CaptureService {
  private readonly logger = new Logger(CaptureService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: QuestionAccessService,
    private readonly storage: StorageService,
    private readonly questions: QuestionsService,
    private readonly bank: ExamBankService,
    private readonly limits: SharedLimitsService,
    @Optional() private readonly ai?: AiService,
    @Optional() private readonly planUsage?: PlanUsageService,
  ) {}

  // ---------------------------------------------------------------------------
  // Captura e páginas
  // ---------------------------------------------------------------------------

  async create(userId: string) {
    await this.access.getPersonalWorkspaceOrThrow(userId);
    if (!(await this.limits.allow('capture', userId, CAPTURES_PER_HOUR, 60 * 60_000))) {
      throw new HttpException('Você criou muitas capturas na última hora. Aguarde um pouco.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const open = await this.prisma.questionScanUpload.count({
      where: { userId, createdAt: { gte: this.retentionLimit() }, OR: [{ processing: null }, { processing: { result: null } }] },
    });
    if (open >= MAX_OPEN_CAPTURES) {
      throw new ConflictException('Você tem muitas capturas sem salvar. Salve ou apague algumas antes de começar outra.');
    }
    const capture = await this.prisma.questionScanUpload.create({
      data: { userId, fileUrl: '', metaJson: { version: 2 }, status: QuestionScanStatus.PENDING },
      include: captureInclude,
    });
    return this.view(capture);
  }

  async list(userId: string) {
    const captures = await this.prisma.questionScanUpload.findMany({
      where: { userId, metaJson: { path: ['version'], equals: 2 } },
      include: captureInclude,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return captures.map((c) => this.view(c));
  }

  async get(userId: string, id: string) {
    return this.view(await this.own(userId, id));
  }

  async remove(userId: string, id: string) {
    const capture = await this.own(userId, id);
    if (capture.processing?.result?.questionId) {
      throw new ConflictException('Esta captura já virou uma questão do seu acervo. Apague a questão pelo acervo.');
    }
    await this.prisma.questionScanUpload.delete({ where: { id } });
    await this.storage.remove(capture.images.map((i) => i.storageKey));
  }

  async addImage(userId: string, id: string, dto: CaptureImageDto) {
    const capture = await this.own(userId, id);
    this.assertEditable(capture);
    if (capture.images.length >= MAX_CAPTURE_PAGES) throw new BadRequestException(`Uma captura pode ter até ${MAX_CAPTURE_PAGES} páginas.`);
    let checked;
    try {
      checked = checkCaptureImage(dto.dataBase64, dto.mimeType);
    } catch (error) {
      if (error instanceof CaptureImageError) throw new BadRequestException(error.message);
      throw error;
    }
    if (capture.images.some((i) => i.sha256 === checked.sha256)) throw new BadRequestException('Esta foto já foi adicionada a esta captura.');
    const imageId = randomUUID();
    const storageKey = captureImageKey(userId, id, imageId, checked.mimeType);
    await this.storage.put(storageKey, checked.bytes, checked.mimeType);
    try {
      await this.prisma.$transaction([
        this.prisma.questionScanImage.create({
          data: {
            id: imageId,
            uploadId: id,
            pageOrder: (capture.images[capture.images.length - 1]?.pageOrder ?? 0) + 1,
            storageKey,
            mimeType: checked.mimeType,
            sizeBytes: checked.bytes.length,
            width: checked.width,
            height: checked.height,
            sha256: checked.sha256,
          },
        }),
        // Página nova pede leitura nova.
        this.prisma.questionScanUpload.update({ where: { id }, data: { status: QuestionScanStatus.UPLOADED } }),
      ]);
    } catch (error) {
      await this.storage.remove([storageKey]);
      throw error;
    }
    return this.get(userId, id);
  }

  async removeImage(userId: string, id: string, imageId: string) {
    const capture = await this.own(userId, id);
    this.assertEditable(capture);
    const image = capture.images.find((i) => i.id === imageId);
    if (!image) throw new NotFoundException('Página não encontrada.');
    const rest = capture.images.filter((i) => i.id !== imageId);
    await this.prisma.$transaction([
      this.prisma.questionScanImage.delete({ where: { id: imageId } }),
      ...rest.map((img, index) => this.prisma.questionScanImage.update({ where: { id: img.id }, data: { pageOrder: index + 1 } })),
      this.prisma.questionScanUpload.update({ where: { id }, data: { status: rest.length ? QuestionScanStatus.UPLOADED : QuestionScanStatus.PENDING } }),
    ]);
    await this.storage.remove([image.storageKey]);
    return this.get(userId, id);
  }

  async reorderImages(userId: string, id: string, imageIds: string[]) {
    const capture = await this.own(userId, id);
    this.assertEditable(capture);
    const current = new Set(capture.images.map((i) => i.id));
    if (imageIds.length !== current.size || new Set(imageIds).size !== imageIds.length || !imageIds.every((i) => current.has(i))) {
      throw new BadRequestException('Envie todas as páginas da captura, cada uma uma vez.');
    }
    await this.prisma.$transaction(imageIds.map((imageId, index) => this.prisma.questionScanImage.update({ where: { id: imageId }, data: { pageOrder: index + 1 } })));
    return this.get(userId, id);
  }

  async imageFile(userId: string, id: string, imageId: string) {
    const capture = await this.own(userId, id);
    const image = capture.images.find((i) => i.id === imageId);
    if (!image) throw new NotFoundException('Página não encontrada.');
    return { data: await this.storage.get(image.storageKey), mimeType: image.mimeType };
  }

  // ---------------------------------------------------------------------------
  // Reconhecimento (em segundo plano)
  // ---------------------------------------------------------------------------

  /**
   * Começa a leitura e responde na hora (o app consulta o andamento). Uma
   * leitura por vez por captura; repetir o pedido durante a leitura não cobra
   * de novo. Cada leitura gasta uma mensagem da LuminIA do plano, devolvida
   * se a leitura falhar.
   */
  async process(userId: string, id: string) {
    const capture = await this.own(userId, id);
    if (capture.processing?.result?.questionId) throw new ConflictException('Esta captura já foi salva no seu acervo.');
    if (!capture.images.length) throw new BadRequestException('Adicione ao menos uma foto da questão.');
    const now = new Date();
    const stale = new Date(now.getTime() - STALE_PROCESSING_MS);
    if (capture.status === QuestionScanStatus.PROCESSING && capture.processingStartedAt && capture.processingStartedAt > stale) {
      return this.view(capture);
    }
    if (capture.attempts >= MAX_READ_ATTEMPTS) {
      throw new HttpException('Esta captura chegou ao limite de reconhecimentos. Confira e digite o que faltar, ou comece uma nova captura.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const usage = this.planUsage ? await this.planUsage.consume(userId, PlanFeature.LUMINIA_MESSAGE, now) : null;
    const claimed = await this.prisma.questionScanUpload.updateMany({
      where: {
        id,
        userId,
        attempts: { lt: MAX_READ_ATTEMPTS },
        OR: [{ status: { not: QuestionScanStatus.PROCESSING } }, { processingStartedAt: null }, { processingStartedAt: { lt: stale } }],
      },
      data: { status: QuestionScanStatus.PROCESSING, attempts: { increment: 1 }, processingStartedAt: now },
    });
    if (!claimed.count) {
      // Outro pedido começou a mesma leitura: nada a cobrar.
      if (usage) await this.planUsage!.refund(userId, PlanFeature.LUMINIA_MESSAGE, usage.period).catch(() => undefined);
      return this.get(userId, id);
    }
    runInBackground(this.read(id, userId, now, usage?.period ?? null));
    return this.get(userId, id);
  }

  /** A leitura em si. Nunca lança: o resultado (ou o erro) fica gravado. */
  async read(id: string, userId: string, startedAt: Date, quotaPeriod: string | null): Promise<void> {
    try {
      const images = await this.prisma.questionScanImage.findMany({ where: { uploadId: id }, orderBy: { pageOrder: 'asc' } });
      const dataUrls = await Promise.all(images.map(async (img) => `data:${img.mimeType};base64,${(await this.storage.get(img.storageKey)).toString('base64')}`));
      if (!this.ai) throw new ProviderError('O reconhecimento por IA não está configurado neste ambiente.');
      const result = await withAiOperation({ feature: 'QUESTION_SCAN', userId }, () =>
        this.ai!.generateStructured({ system: CAPTURE_SYSTEM, prompt: CAPTURE_PROMPT, images: dataUrls, maxTokens: 4000, timeoutMs: 120_000, temperature: 0 }),
      );
      if (!result?.text?.trim()) throw new ProviderError('O reconhecimento por IA não está disponível agora. Tente de novo em instantes.');
      const reading = parseCaptureReading(result.text, images.length);
      await this.saveReading(id, startedAt, reading, result.model);
    } catch (error) {
      const message =
        error instanceof CaptureNotReadableError || error instanceof ProviderError
          ? error.message
          : error instanceof CaptureSchemaError
            ? 'O reconhecimento devolveu um resultado fora do formato. Tente de novo.'
            : PROVIDER_FAILURE;
      if (!(error instanceof CaptureNotReadableError)) this.logger.warn(`Captura ${id}: leitura falhou: ${(error as Error).message}`);
      await this.saveFailure(id, startedAt, message).catch((e) => this.logger.warn(`Captura ${id}: não gravou a falha: ${(e as Error).message}`));
      if (quotaPeriod && this.planUsage) await this.planUsage.refund(userId, PlanFeature.LUMINIA_MESSAGE, quotaPeriod).catch(() => undefined);
    }
  }

  private async saveReading(id: string, startedAt: Date, reading: CaptureReading, model: string) {
    const fields = {
      stemText: stemMarkdown(reading),
      alternativesJson: reading.alternatives.length ? reading.alternatives.map((a, i) => ({ position: i + 1, text: a.text })) : Prisma.JsonNull,
      subject: reading.classification.subject,
      topic: reading.classification.topic,
      difficulty: reading.classification.difficulty,
      explanationJson: Prisma.JsonNull,
      confidence: reading.confidence,
      warningsJson: reading.warnings.length ? reading.warnings : Prisma.JsonNull,
      contentJson: reading as unknown as Prisma.InputJsonValue,
      model: model.slice(0, 160),
      promptVersion: CAPTURE_PROMPT_VERSION,
      status: 'COMPLETED' as const,
      errorMessage: null,
      startedAt,
      finishedAt: new Date(),
    };
    await this.prisma.$transaction(async (tx) => {
      // Só grava se esta ainda é a leitura em andamento (uma mais nova vence).
      const current = await tx.questionScanUpload.updateMany({
        where: { id, status: QuestionScanStatus.PROCESSING, processingStartedAt: startedAt },
        data: { status: reading.needsReview ? QuestionScanStatus.NEEDS_REVIEW : QuestionScanStatus.COMPLETED },
      });
      if (!current.count) return;
      await tx.questionScanProcessing.upsert({ where: { uploadId: id }, create: { uploadId: id, ...fields }, update: fields });
    });
  }

  private async saveFailure(id: string, startedAt: Date, message: string) {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.questionScanUpload.updateMany({
        where: { id, status: QuestionScanStatus.PROCESSING, processingStartedAt: startedAt },
        data: { status: QuestionScanStatus.FAILED },
      });
      if (!current.count) return;
      const fields = { status: 'FAILED' as const, errorMessage: message.slice(0, 500), startedAt, finishedAt: new Date() };
      await tx.questionScanProcessing.upsert({ where: { uploadId: id }, create: { uploadId: id, ...fields }, update: fields });
    });
  }

  // ---------------------------------------------------------------------------
  // Salvar no acervo privado
  // ---------------------------------------------------------------------------

  /**
   * Salva a questão conferida no acervo do aluno (workspace pessoal). Só ele
   * vê. Com gabarito completo, fica pronta para responder; sem ele, fica como
   * rascunho (dá para estudar e usar o quadro branco, sem correção automática).
   */
  async save(userId: string, id: string, dto: SaveCaptureDto) {
    const capture = await this.own(userId, id);
    if (capture.status === QuestionScanStatus.PROCESSING) throw new ConflictException('Espere o reconhecimento terminar.');
    if (capture.processing?.result?.questionId) {
      throw new ConflictException({ message: 'Esta captura já foi salva no seu acervo.', questionId: capture.processing.result.questionId });
    }
    const personal = await this.access.getPersonalWorkspaceOrThrow(userId);
    const declaration = cleanDeclaration(dto.source);
    const reading = (capture.processing?.contentJson ?? null) as CaptureReading | null;
    const metadata: CaptureMetadata = {
      captureId: id,
      declaration,
      description: describeSource(declaration),
      reading: reading ? { confidence: reading.confidence, inferred: reading.inferred, model: capture.processing?.model ?? null } : null,
    };

    const questionId = await this.prisma.$transaction(async (tx) => {
      const qid = await this.bank.insertQuestion(tx, userId, personal.id, { ...dto.question, examNumber: declaration.originalNumber ?? dto.question.examNumber, paperId: undefined, examId: undefined }, QuestionRevisionAction.CREATED, {
        status: QuestionStatus.DRAFT,
        sourceType: QuestionSourceType.IMPORTED,
        sourceName: 'Captura Inteligente',
        sourceId: `${CAPTURE_SOURCE}${id}`,
        license: null,
        metadata: { capture: metadata } as unknown as Prisma.InputJsonValue,
        answerOptional: true,
        note: 'Capturada por foto e conferida pelo aluno.',
      });
      await tx.question.update({ where: { id: qid }, data: { year: declaration.year ?? null, sourceUrl: declaration.sourceUrl ?? null } });
      // A foto original acompanha a questão (a figura pode ser necessária para resolver).
      await tx.questionAsset.createMany({
        data: capture.images.map((img) => ({
          questionId: qid,
          mimeType: img.mimeType,
          sizeBytes: img.sizeBytes,
          storageKey: img.storageKey,
          kind: 'ORIGINAL_PAGE',
          position: img.pageOrder,
          alt: `Foto original da questão, página ${img.pageOrder}`,
        })),
      });
      const processing =
        capture.processing ??
        (await tx.questionScanProcessing.create({ data: { uploadId: id, status: 'COMPLETED', errorMessage: 'Digitada pelo aluno, sem reconhecimento.', finishedAt: new Date() } }));
      await tx.questionScanResult.create({
        data: {
          processingId: processing.id,
          userId,
          questionId: qid,
          finalStem: dto.question.stem,
          finalAlternatives: (dto.question.alternatives ?? []) as unknown as Prisma.InputJsonValue,
          finalSubject: dto.question.subject ?? '',
          finalTopic: dto.question.topic ?? '',
          finalDifficulty: dto.question.difficulty,
        },
      });
      await tx.questionScanUpload.update({ where: { id }, data: { sourceJson: declaration as unknown as Prisma.InputJsonValue } });
      await this.refreshPrivateStatus(tx, qid);
      return qid;
    });
    return this.getPrivate(userId, questionId);
  }

  // ---------------------------------------------------------------------------
  // Acervo privado
  // ---------------------------------------------------------------------------

  async listPrivate(userId: string) {
    const personal = await this.access.getPersonalWorkspaceOrThrow(userId);
    const rows = await this.prisma.question.findMany({
      where: { workspaceId: personal.id, parentId: null, sourceId: { startsWith: CAPTURE_SOURCE } },
      select: {
        id: true,
        stem: true,
        type: true,
        status: true,
        subject: true,
        topic: true,
        createdAt: true,
        metadata: true,
        contributions: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } },
        _count: { select: { assets: true, solutions: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((q) => ({
      id: q.id,
      excerpt: excerpt(q.stem),
      type: q.type,
      answerable: q.status === QuestionStatus.PUBLISHED,
      subject: q.subject,
      topic: q.topic,
      createdAt: q.createdAt,
      source: captureMeta(q.metadata)?.description ?? null,
      publicationStatus: publicationStatus(q.contributions[0]?.status),
      images: q._count.assets,
      solutions: q._count.solutions,
    }));
  }

  async getPrivate(userId: string, questionId: string) {
    const question = await this.ownPrivate(userId, questionId);
    const meta = captureMeta(question.metadata);
    const contribution = question.contributions[0] ?? null;
    const declaration = meta?.declaration ?? null;
    const check = declaration ? checkPublication(declaration) : { allowed: false as const, reason: 'Informe a origem da questão.' };
    return {
      question: await this.questions.findById(userId, questionId, true),
      captureId: meta?.captureId ?? null,
      source: declaration,
      sourceDescription: meta?.description ?? null,
      reading: meta?.reading ?? null,
      answerable: question.status === QuestionStatus.PUBLISHED,
      missing: publishProblems({ ...question, parts: question.parts }),
      images: question.assets.map((a) => ({ id: a.id, kind: a.kind, position: a.position, alt: a.alt, mimeType: a.mimeType })),
      publication: {
        status: publicationStatus(contribution?.status),
        note: contribution?.reviewNote ?? null,
        reviewedAt: contribution?.reviewedAt ?? null,
        bankQuestionId: contribution?.status === ContributionStatus.APPROVED ? contribution.bankQuestionId : null,
        canRequest: check.allowed,
        blockedReason: check.allowed ? null : check.reason,
      },
    };
  }

  async updatePrivate(userId: string, questionId: string, dto: UpdatePrivateQuestionDto) {
    const question = await this.ownPrivate(userId, questionId);
    if (question.contributions[0]?.status === ContributionStatus.PENDING_REVIEW) {
      throw new ConflictException('A questão está em análise para o banco compartilhado. Cancele o envio para editar.');
    }
    if (dto.question) {
      const { paperId: _paper, examId: _exam, ...rest } = dto.question;
      await this.bank.updateInWorkspace(userId, questionId, question.workspaceId, rest, { answerOptional: true, allowTypeChange: true });
    }
    await this.prisma.$transaction(async (tx) => {
      if (dto.source) {
        const declaration = cleanDeclaration(dto.source);
        const meta = captureMeta(question.metadata);
        await tx.question.update({
          where: { id: questionId },
          data: {
            year: declaration.year ?? null,
            examNumber: declaration.originalNumber ?? null,
            sourceUrl: declaration.sourceUrl ?? null,
            metadata: { ...(question.metadata as object), capture: { ...meta, declaration, description: describeSource(declaration) } } as unknown as Prisma.InputJsonValue,
          },
        });
      }
      await this.refreshPrivateStatus(tx, questionId);
    });
    return this.getPrivate(userId, questionId);
  }

  /** Apaga a questão do acervo, a captura e as fotos. A cópia já aprovada no banco continua. */
  async deletePrivate(userId: string, questionId: string) {
    const question = await this.ownPrivate(userId, questionId);
    const meta = captureMeta(question.metadata);
    const pending = question.contributions[0];
    if (pending && (pending.status === ContributionStatus.PENDING_REVIEW || pending.status === ContributionStatus.NEEDS_CORRECTION)) {
      await this.withdraw(userId, questionId);
    }
    const capture = meta?.captureId ? await this.prisma.questionScanUpload.findFirst({ where: { id: meta.captureId, userId }, include: { images: true } }) : null;
    const keys = [...question.assets.map((a) => a.storageKey), ...(capture?.images.map((i) => i.storageKey) ?? [])].filter((k): k is string => Boolean(k));
    await this.prisma.$transaction(async (tx) => {
      await tx.question.deleteMany({ where: { parentId: questionId } });
      await tx.question.delete({ where: { id: questionId } });
      if (capture) await tx.questionScanUpload.delete({ where: { id: capture.id } });
    });
    await this.storage.remove([...new Set(keys)]);
  }

  async addFigure(userId: string, questionId: string, dto: FigureUploadDto) {
    const question = await this.ownPrivate(userId, questionId);
    const figures = question.assets.filter((a) => a.kind === 'FIGURE');
    if (question.assets.length >= MAX_FIGURES + MAX_CAPTURE_PAGES) throw new BadRequestException(`Limite de ${MAX_FIGURES} figuras por questão.`);
    let checked;
    try {
      checked = checkCaptureImage(dto.dataBase64, undefined, { minSide: 24 });
    } catch (error) {
      if (error instanceof CaptureImageError) throw new BadRequestException(error.message);
      throw error;
    }
    const assetId = randomUUID();
    const storageKey = `questions/${userId}/${questionId}/${assetId}.${extensionOf(checked.mimeType)}`;
    await this.storage.put(storageKey, checked.bytes, checked.mimeType);
    const asset = await this.prisma.questionAsset.create({
      data: { id: assetId, questionId, mimeType: checked.mimeType, sizeBytes: checked.bytes.length, storageKey, kind: 'FIGURE', position: figures.length + 1, alt: dto.alt?.trim() ?? '' },
      select: { id: true, kind: true, position: true, alt: true, mimeType: true },
    });
    return asset;
  }

  async removeFigure(userId: string, questionId: string, assetId: string) {
    const question = await this.ownPrivate(userId, questionId);
    const asset = question.assets.find((a) => a.id === assetId && a.kind === 'FIGURE');
    if (!asset) throw new NotFoundException('Figura não encontrada.');
    await this.prisma.questionAsset.delete({ where: { id: assetId } });
    if (asset.storageKey) await this.storage.remove([asset.storageKey]);
  }

  // ---------------------------------------------------------------------------
  // Duplicidade e publicação no banco compartilhado
  // ---------------------------------------------------------------------------

  /** Possíveis duplicatas no banco. O aluno só vê o conteúdo das publicadas. */
  async duplicates(userId: string, questionId: string) {
    const question = await this.ownPrivate(userId, questionId);
    const matches = await this.findDuplicates(question, userId);
    return this.duplicatesView(matches.matches, matches.byId);
  }

  async requestPublication(userId: string, questionId: string, dto: PublicationRequestDto) {
    if (dto.source) await this.updatePrivate(userId, questionId, { source: dto.source });
    const question = await this.ownPrivate(userId, questionId);
    const meta = captureMeta(question.metadata);
    const declaration = meta?.declaration;
    if (!declaration) throw new UnprocessableEntityException('Informe a origem da questão antes de compartilhar.');
    const check = checkPublication(declaration);
    if (!check.allowed) throw new UnprocessableEntityException(check.reason);

    const last = question.contributions[0];
    if (last?.status === ContributionStatus.PENDING_REVIEW) throw new ConflictException('Esta questão já está em análise.');
    if (last?.status === ContributionStatus.APPROVED) throw new ConflictException('Esta questão já foi publicada no banco compartilhado.');
    if (question.stem.trim().length < 20) throw new BadRequestException('Complete o enunciado antes de compartilhar.');
    if (question.type === QuestionType.MULTIPLE_CHOICE && question.alternatives.length < 2) throw new BadRequestException('Cadastre as alternativas antes de compartilhar.');

    const { matches, byId } = await this.findDuplicates(question, userId);
    const visible = this.duplicatesView(matches, byId);
    const exact = visible.find((d) => d.visible && d.score >= 0.95);
    if (exact) {
      throw new ConflictException({
        code: 'DUPLICATE',
        message: 'Esta questão já existe no banco da LUMINA. Em vez de enviar uma cópia, abra a existente e sugira uma correção, se for o caso.',
        duplicates: visible,
      });
    }
    if (visible.length && !dto.acknowledgeDuplicates) {
      throw new ConflictException({ code: 'POSSIBLE_DUPLICATES', message: 'Encontramos questões parecidas. Confira antes de enviar.', duplicates: visible });
    }
    if (!(await this.limits.allow('contribution', userId, CONTRIBUTIONS_PER_DAY, 24 * 60 * 60_000))) {
      throw new HttpException(`Você pode enviar até ${CONTRIBUTIONS_PER_DAY} questões por dia.`, HttpStatus.TOO_MANY_REQUESTS);
    }

    const bank = await this.access.getBankWorkspace();
    if (!bank) throw new NotFoundException('Banco central de questões não encontrado.');
    const payload = toBankDto(question);
    const now = new Date();
    const institution = institutionOf(declaration);
    const duplicatesJson = matches as unknown as Prisma.InputJsonValue;
    const options = {
      status: QuestionStatus.IN_REVIEW,
      sourceType: QuestionSourceType.CONTRIBUTION,
      sourceName: (institution ?? 'Contribuição de estudante').slice(0, 120),
      license: licenseFor(check.basis, now),
      metadata: { contribution: { fromQuestionId: questionId, declaration, description: describeSource(declaration) } } as unknown as Prisma.InputJsonValue,
      answerOptional: true,
      note: 'Contribuição de estudante (Captura Inteligente).',
    };

    // Correção pedida pelo revisor: a mesma cópia volta para a análise.
    if (last?.status === ContributionStatus.NEEDS_CORRECTION && last.bankQuestionId) {
      await this.bank.updateInWorkspace(userId, last.bankQuestionId, bank.id, payload, { answerOptional: true, allowTypeChange: true });
      await this.prisma.$transaction([
        this.prisma.question.update({ where: { id: last.bankQuestionId }, data: { status: QuestionStatus.IN_REVIEW, year: declaration.year ?? null, examNumber: declaration.originalNumber ?? null } }),
        this.prisma.question.updateMany({ where: { parentId: last.bankQuestionId, status: { not: QuestionStatus.ARCHIVED } }, data: { status: QuestionStatus.IN_REVIEW } }),
        this.prisma.questionContribution.update({
          where: { id: last.id },
          data: { status: ContributionStatus.PENDING_REVIEW, sourceKind: declaration.kind, sourceDeclaration: declaration as unknown as Prisma.InputJsonValue, rightsBasis: check.basis, duplicatesJson },
        }),
      ]);
      await this.copyAssets(question, last.bankQuestionId, true);
      return this.getPrivate(userId, questionId);
    }

    const bankQuestionId = await this.prisma.$transaction(async (tx) => {
      const id = await this.bank.insertQuestion(tx, userId, bank.id, payload, QuestionRevisionAction.CREATED, options);
      await tx.question.update({ where: { id }, data: { year: declaration.year ?? null, examNumber: declaration.originalNumber ?? null, sourceUrl: declaration.sourceUrl ?? null } });
      await tx.questionContribution.create({
        data: {
          userId,
          questionId,
          bankQuestionId: id,
          status: ContributionStatus.PENDING_REVIEW,
          sourceKind: declaration.kind,
          sourceDeclaration: declaration as unknown as Prisma.InputJsonValue,
          rightsBasis: check.basis,
          duplicatesJson,
        },
      });
      return id;
    });
    try {
      await this.copyAssets(question, bankQuestionId, false);
    } catch (error) {
      // Sem as imagens a cópia ficaria incompleta: desfaz o envio.
      await this.prisma.question.deleteMany({ where: { OR: [{ id: bankQuestionId }, { parentId: bankQuestionId }] } });
      await this.prisma.questionContribution.deleteMany({ where: { questionId, bankQuestionId: null, status: ContributionStatus.PENDING_REVIEW } });
      throw error;
    }
    return this.getPrivate(userId, questionId);
  }

  /** Cancela o envio em análise (ou à espera de correção). A cópia no banco é arquivada. */
  async withdraw(userId: string, questionId: string) {
    const question = await this.ownPrivate(userId, questionId);
    const last = question.contributions[0];
    if (!last || (last.status !== ContributionStatus.PENDING_REVIEW && last.status !== ContributionStatus.NEEDS_CORRECTION)) {
      throw new ConflictException('Não há envio em análise para cancelar.');
    }
    await this.prisma.$transaction([
      this.prisma.questionContribution.update({ where: { id: last.id }, data: { status: ContributionStatus.WITHDRAWN } }),
      ...(last.bankQuestionId
        ? [this.prisma.question.updateMany({ where: { OR: [{ id: last.bankQuestionId }, { parentId: last.bankQuestionId }], status: { not: QuestionStatus.PUBLISHED } }, data: { status: QuestionStatus.ARCHIVED } })]
        : []),
    ]);
    return this.getPrivate(userId, questionId);
  }

  /** Denúncia ou sugestão de correção sobre uma questão que o aluno consegue ver. */
  async reportQuestion(userId: string, questionId: string, dto: ContentReportDto) {
    await this.questions.findAccessible(userId, questionId);
    if (!(await this.limits.allow('content-report', userId, REPORTS_PER_DAY, 24 * 60 * 60_000))) {
      throw new HttpException('Você enviou muitas denúncias hoje. Tente amanhã.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const open = await this.prisma.contentReport.findFirst({ where: { reporterId: userId, questionId, status: 'OPEN' }, select: { id: true } });
    if (open) throw new ConflictException('Você já enviou um aviso sobre esta questão. A equipe vai analisar.');
    const report = await this.prisma.contentReport.create({
      data: { reporterId: userId, questionId, reason: dto.reason, details: dto.details?.trim() || null },
      select: { id: true, status: true, createdAt: true },
    });
    return report;
  }

  // ---------------------------------------------------------------------------
  // Retenção
  // ---------------------------------------------------------------------------

  /** Apaga capturas não salvas há mais de 30 dias, com as fotos. */
  async cleanup(now = new Date()): Promise<number> {
    const old = await this.prisma.questionScanUpload.findMany({
      where: { createdAt: { lt: this.retentionLimit(now) }, metaJson: { path: ['version'], equals: 2 }, OR: [{ processing: null }, { processing: { result: null } }] },
      select: { id: true, images: { select: { storageKey: true } } },
      take: 200,
    });
    if (!old.length) return 0;
    await this.prisma.questionScanUpload.deleteMany({ where: { id: { in: old.map((c) => c.id) } } });
    await this.storage.remove(old.flatMap((c) => c.images.map((i) => i.storageKey)));
    return old.length;
  }

  // ---------------------------------------------------------------------------
  // Apoio
  // ---------------------------------------------------------------------------

  private retentionLimit(now = new Date()) {
    return new Date(now.getTime() - CAPTURE_RETENTION_DAYS * 24 * 60 * 60_000);
  }

  /** A captura do próprio aluno (de outro aluno: 404, sem revelar que existe). */
  private async own(userId: string, id: string): Promise<CaptureRecord> {
    const capture = await this.prisma.questionScanUpload.findFirst({ where: { id, userId }, include: captureInclude });
    if (!capture) throw new NotFoundException('Captura não encontrada.');
    return capture;
  }

  private assertEditable(capture: CaptureRecord) {
    if (capture.status === QuestionScanStatus.PROCESSING) throw new ConflictException('Espere o reconhecimento terminar.');
    if (capture.processing?.result?.questionId) throw new ConflictException('Esta captura já foi salva no seu acervo.');
  }

  /** Questão capturada do acervo do aluno (de outro aluno: 404). */
  private async ownPrivate(userId: string, questionId: string): Promise<PrivateQuestion> {
    const personal = await this.access.getPersonalWorkspaceOrThrow(userId);
    const question = await this.prisma.question.findFirst({
      where: { id: questionId, workspaceId: personal.id, parentId: null, sourceId: { startsWith: CAPTURE_SOURCE } },
      include: privateInclude,
    });
    if (!question) throw new NotFoundException('Questão não encontrada no seu acervo.');
    return question;
  }

  /** Com gabarito completo, pronta para responder; sem ele, rascunho. */
  private async refreshPrivateStatus(tx: Tx, questionId: string) {
    const question = await tx.question.findUniqueOrThrow({
      where: { id: questionId },
      include: { alternatives: true, parts: { where: { status: { notIn: [QuestionStatus.ARCHIVED, QuestionStatus.REJECTED] } }, include: { alternatives: true } } },
    });
    const status = publishProblems(question).length ? QuestionStatus.DRAFT : QuestionStatus.PUBLISHED;
    await tx.question.update({ where: { id: questionId }, data: { status, ...(status === QuestionStatus.PUBLISHED ? { publishedAt: question.publishedAt ?? new Date() } : {}) } });
    await tx.question.updateMany({ where: { parentId: questionId, status: { notIn: [QuestionStatus.ARCHIVED, QuestionStatus.REJECTED] } }, data: { status } });
  }

  private async findDuplicates(question: PrivateQuestion, userId: string) {
    const bank = await this.access.getBankWorkspace();
    if (!bank) return { matches: [] as DuplicateMatch[], byId: new Map<string, DuplicateRow>() };
    const meta = captureMeta(question.metadata);
    const declaration = meta?.declaration ?? null;
    const alternatives = question.alternatives.map((a) => a.text);

    // A mesma foto já enviada por outra pessoa e levada ao banco.
    const capture = meta?.captureId ? await this.prisma.questionScanImage.findMany({ where: { uploadId: meta.captureId }, select: { sha256: true } }) : [];
    const samePhoto = capture.length
      ? await this.prisma.questionContribution.findMany({
          where: {
            bankQuestionId: { not: null },
            userId: { not: userId },
            question: { scanResults: { some: { processing: { upload: { images: { some: { sha256: { in: capture.map((c) => c.sha256) } } } } } } } },
          },
          select: { bankQuestionId: true },
          take: 20,
        })
      : [];
    const samePhotoIds = new Set(samePhoto.map((c) => c.bankQuestionId!));

    const terms = searchTerms(question.stem);
    const or: Prisma.QuestionWhereInput[] = [
      ...terms.map((t) => ({ stem: { contains: t, mode: Prisma.QueryMode.insensitive } })),
      ...(samePhotoIds.size ? [{ id: { in: [...samePhotoIds] } }] : []),
      ...(declaration?.year && declaration.originalNumber ? [{ year: declaration.year, examNumber: declaration.originalNumber }] : []),
    ];
    if (!or.length) return { matches: [], byId: new Map() };
    const rows: DuplicateRow[] = await this.prisma.question.findMany({
      where: { workspaceId: bank.id, parentId: null, status: { in: [QuestionStatus.PUBLISHED, QuestionStatus.IN_REVIEW] }, OR: or },
      select: duplicateSelect,
      take: 300,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const candidates: DuplicateCandidate[] = rows.map((r) => {
      const alts = r.alternatives.map((a) => a.text);
      return {
        id: r.id,
        stem: r.stem,
        alternatives: alts,
        institution: r.examRef?.series?.examName || r.exam || r.sourceName,
        year: r.year,
        originalNumber: r.examNumber,
        textHash: textHash(r.stem, alts),
        samePhoto: samePhotoIds.has(r.id),
      };
    });
    const input = {
      stem: question.stem,
      alternatives,
      institution: declaration ? institutionOf(declaration) : null,
      year: declaration?.year ?? question.year,
      originalNumber: declaration?.originalNumber ?? question.examNumber,
    };
    return { matches: rankDuplicates(input, candidates), byId };
  }

  private duplicatesView(matches: DuplicateMatch[], byId: Map<string, DuplicateRow>) {
    return matches.map((m) => {
      const row = byId.get(m.id);
      const visible = row?.status === QuestionStatus.PUBLISHED;
      return {
        id: visible ? m.id : null,
        score: m.score,
        level: m.level,
        reasons: m.reasons,
        visible,
        // Questão ainda em análise: o aluno sabe que existe, mas não vê o conteúdo.
        excerpt: visible && row ? excerpt(row.stem) : null,
        board: visible ? (row?.examRef?.series?.examName || row?.exam || null) : null,
        year: visible ? (row?.year ?? null) : null,
        number: visible ? (row?.examNumber ?? null) : null,
      };
    });
  }

  /**
   * Copia as imagens da questão do aluno para a cópia no banco (arquivos
   * novos, para a cópia não depender do acervo do aluno) e troca as
   * referências asset:ID no enunciado.
   */
  private async copyAssets(question: PrivateQuestion, bankQuestionId: string, replace: boolean) {
    if (replace) {
      const old = await this.prisma.questionAsset.findMany({ where: { questionId: bankQuestionId }, select: { id: true, storageKey: true } });
      await this.prisma.questionAsset.deleteMany({ where: { questionId: bankQuestionId } });
      await this.storage.remove(old.map((a) => a.storageKey).filter((k): k is string => Boolean(k)));
    }
    const mapping = new Map<string, string>();
    const created: Prisma.QuestionAssetCreateManyInput[] = [];
    for (const asset of question.assets) {
      const id = randomUUID();
      const bytes = asset.data ? Buffer.from(asset.data) : asset.storageKey ? await this.storage.get(asset.storageKey) : null;
      if (!bytes) continue;
      const storageKey = `bank/contributions/${bankQuestionId}/${id}.${extensionOf(asset.mimeType as CaptureMime)}`;
      await this.storage.put(storageKey, bytes, asset.mimeType);
      mapping.set(asset.id, id);
      created.push({ id, questionId: bankQuestionId, mimeType: asset.mimeType, sizeBytes: bytes.length, storageKey, kind: asset.kind, position: asset.position, alt: asset.alt });
    }
    if (created.length) await this.prisma.questionAsset.createMany({ data: created });
    if (!mapping.size) return;
    const swap = (text: string) => text.replace(/asset:([0-9a-f-]{36})/g, (match, id: string) => (mapping.has(id) ? `asset:${mapping.get(id)}` : match));
    const targets = await this.prisma.question.findMany({ where: { OR: [{ id: bankQuestionId }, { parentId: bankQuestionId }] }, select: { id: true, stem: true } });
    for (const target of targets) {
      const stem = swap(target.stem);
      if (stem !== target.stem) await this.prisma.question.update({ where: { id: target.id }, data: { stem } });
    }
  }

  private view(capture: CaptureRecord) {
    const processing = capture.processing;
    const reading = (processing?.contentJson ?? null) as CaptureReading | null;
    return {
      id: capture.id,
      status: capture.status,
      attempts: capture.attempts,
      attemptsLeft: Math.max(0, MAX_READ_ATTEMPTS - capture.attempts),
      createdAt: capture.createdAt,
      updatedAt: capture.updatedAt,
      images: capture.images.map((i) => ({ id: i.id, pageOrder: i.pageOrder, width: i.width, height: i.height, mimeType: i.mimeType, sizeBytes: i.sizeBytes })),
      reading,
      warnings: reading?.warnings ?? [],
      error: capture.status === QuestionScanStatus.FAILED ? (processing?.errorMessage ?? PROVIDER_FAILURE) : null,
      source: (capture.sourceJson ?? null) as SourceDeclaration | null,
      savedQuestionId: processing?.result?.questionId ?? null,
    };
  }
}

class ProviderError extends Error {}

const duplicateSelect = {
  id: true,
  stem: true,
  status: true,
  year: true,
  examNumber: true,
  exam: true,
  sourceName: true,
  alternatives: { select: { text: true }, orderBy: { position: 'asc' } },
  examRef: { select: { series: { select: { examName: true, board: { select: { shortName: true } } } } } },
} satisfies Prisma.QuestionSelect;
type DuplicateRow = Prisma.QuestionGetPayload<{ select: typeof duplicateSelect }>;

function excerpt(stem: string, max = 220): string {
  const plain = stem.replace(/!\[[^\]]*\]\([^)]*\)/g, '[imagem]').replace(/\s+/g, ' ').trim();
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

function captureMeta(metadata: unknown): CaptureMetadata | null {
  const capture = (metadata as { capture?: CaptureMetadata } | null)?.capture;
  return capture && typeof capture === 'object' ? capture : null;
}

export function publicationStatus(status: ContributionStatus | undefined | null): PublicationStatus {
  return !status || status === ContributionStatus.WITHDRAWN ? 'PRIVATE' : status;
}

/** Só os campos conhecidos, aparados. */
function cleanDeclaration(source: SourceDeclaration): SourceDeclaration {
  const t = (v?: string | null) => v?.trim() || null;
  return {
    kind: source.kind,
    institution: t(source.institution),
    year: source.year ?? null,
    semester: source.semester ?? null,
    phase: t(source.phase),
    subject: t(source.subject),
    originalNumber: source.originalNumber ?? null,
    booklet: t(source.booklet),
    sourceUrl: t(source.sourceUrl),
    details: t(source.details),
    authorshipDeclared: source.authorshipDeclared === true,
    licenseAccepted: source.licenseAccepted === true,
  };
}

/** A questão do acervo no formato do editor do banco, para a cópia. */
function toBankDto(q: PrivateQuestion): BankQuestionDto {
  return {
    type: q.type,
    subjectId: q.subjectId ?? undefined,
    subject: q.subject,
    topicId: q.topicId ?? undefined,
    topic: q.topic,
    difficulty: q.difficulty,
    stem: q.stem,
    explanation: q.explanation ?? undefined,
    alternatives: q.type === QuestionType.MULTIPLE_CHOICE ? q.alternatives.map((a) => ({ text: a.text, isCorrect: a.isCorrect, explanation: a.explanation ?? undefined })) : undefined,
    answerData: (q.answerData ?? undefined) as Record<string, unknown> | undefined,
    parts:
      q.type === QuestionType.COMPOSITE
        ? q.parts.map((p) => ({
            partLabel: p.partLabel ?? 'a',
            type: p.type,
            stem: p.stem,
            explanation: p.explanation ?? undefined,
            alternatives: p.type === QuestionType.MULTIPLE_CHOICE ? p.alternatives.map((a) => ({ text: a.text, isCorrect: a.isCorrect, explanation: a.explanation ?? undefined })) : undefined,
            answerData: (p.answerData ?? undefined) as Record<string, unknown> | undefined,
          }))
        : undefined,
  } as BankQuestionDto;
}
