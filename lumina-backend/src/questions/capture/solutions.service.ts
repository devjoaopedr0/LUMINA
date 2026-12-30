import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PlanFeature, Prisma, ReportStatus, SolutionStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { withAiOperation } from '../../ai/ai-usage';
import { AiService } from '../../ai/ai.service';
import { SharedLimitsService } from '../../common/shared-limits.service';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { PlanUsageService } from '../../plans/plan-usage.service';
import { StorageService } from '../../storage/storage.service';
import { QuestionAccessService } from '../question-access.service';
import { QuestionsService } from '../questions.service';
import { CaptureImageError, checkCaptureImage, extensionOf } from './capture-images';
import type { ContentReportDto, FigureUploadDto, ModerateReportDto, SolutionDto } from './capture.dto';

/** Denúncias abertas de pessoas diferentes que escondem a resolução até a revisão. */
export const HIDE_AFTER_REPORTS = 3;
const SOLUTIONS_PER_DAY = 20;
const REPORTS_PER_DAY = 20;
const MAX_SOLUTION_IMAGES = 6;
const MAX_REVISIONS = 30;
/** Tamanho máximo da cena do quadro copiada para a resolução. */
const MAX_WHITEBOARD_BYTES = 900_000;

export const SOLUTION_DISCLAIMER =
  'Resolução escrita por um estudante. A LUMINA não confere nem certifica que está correta: confira o raciocínio e use as avaliações e denúncias.';

const AI_REVIEW_SYSTEM = `Você ajuda um estudante a revisar a resolução que ele escreveu para uma questão.
Aponte, em português simples e em no máximo 8 itens curtos:
- passos que não decorrem do anterior, contas que parecem erradas e unidades trocadas;
- trechos confusos que outro estudante não entenderia;
- o que falta para a resolução ficar completa.
Não reescreva a resolução inteira e não dê a resposta final se ela não estiver na resolução.
Nunca afirme que a resolução está certa: diga apenas o que você conferiu e o que parece inconsistente.
Use $...$ para fórmulas.`;

const solutionSelect = {
  id: true,
  questionId: true,
  userId: true,
  content: true,
  method: true,
  whiteboard: true,
  status: true,
  helpfulCount: true,
  reportCount: true,
  editedAt: true,
  createdAt: true,
  user: { select: { profile: { select: { firstName: true } } } },
  images: { select: { id: true, mimeType: true, position: true }, orderBy: { position: 'asc' } },
  _count: { select: { revisions: true } },
} satisfies Prisma.QuestionSolutionSelect;
type SolutionRow = Prisma.QuestionSolutionGetPayload<{ select: typeof solutionSelect }>;

/**
 * Resoluções colaborativas (docs/CAPTURA_INTELIGENTE.md §Resoluções).
 * Aparecem na hora para quem pode ver a questão, marcadas como contribuição
 * de estudante; denúncias de 3 pessoas as escondem até a moderação. Em
 * questão do acervo privado, só o dono vê (e escreve).
 */
@Injectable()
export class SolutionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly questions: QuestionsService,
    private readonly access: QuestionAccessService,
    private readonly storage: StorageService,
    private readonly limits: SharedLimitsService,
    @Optional() private readonly ai?: AiService,
    @Optional() private readonly planUsage?: PlanUsageService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async list(userId: string, questionId: string) {
    await this.questions.findAccessible(userId, questionId);
    const [rows, votes] = await Promise.all([
      this.prisma.questionSolution.findMany({
        where: { questionId, OR: [{ status: SolutionStatus.PUBLISHED }, { userId, status: SolutionStatus.HIDDEN }] },
        select: solutionSelect,
        orderBy: [{ helpfulCount: 'desc' }, { createdAt: 'asc' }],
        take: 100,
      }),
      this.prisma.questionSolutionVote.findMany({ where: { userId, solution: { questionId } }, select: { solutionId: true } }),
    ]);
    const voted = new Set(votes.map((v) => v.solutionId));
    return { disclaimer: SOLUTION_DISCLAIMER, solutions: rows.map((row) => this.view(row, userId, voted.has(row.id))) };
  }

  async create(userId: string, questionId: string, dto: SolutionDto) {
    await this.questions.findAccessible(userId, questionId);
    if (!(await this.limits.allow('solution', userId, SOLUTIONS_PER_DAY, 24 * 60 * 60_000))) {
      throw new HttpException(`Você pode publicar até ${SOLUTIONS_PER_DAY} resoluções por dia.`, HttpStatus.TOO_MANY_REQUESTS);
    }
    const whiteboard = dto.includeWhiteboard ? await this.whiteboardCopy(userId, questionId) : null;
    const row = await this.prisma.questionSolution.create({
      data: {
        questionId,
        userId,
        content: dto.content.trim(),
        method: dto.method?.trim() || null,
        whiteboard: whiteboard ?? Prisma.DbNull,
      },
      select: solutionSelect,
    });
    return this.view(row, userId, false);
  }

  /** Edição pelo autor: a versão anterior vai para o histórico. */
  async update(userId: string, questionId: string, solutionId: string, dto: SolutionDto) {
    const current = await this.ownSolution(userId, questionId, solutionId);
    if (current.status === SolutionStatus.REMOVED) throw new ConflictException('Esta resolução foi removida pela moderação.');
    const whiteboard = dto.includeWhiteboard === undefined ? undefined : dto.includeWhiteboard ? await this.whiteboardCopy(userId, questionId) : null;
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.questionSolutionRevision.create({ data: { solutionId, content: current.content, method: current.method } });
      const old = await tx.questionSolutionRevision.findMany({ where: { solutionId }, orderBy: { createdAt: 'desc' }, skip: MAX_REVISIONS, select: { id: true } });
      if (old.length) await tx.questionSolutionRevision.deleteMany({ where: { id: { in: old.map((r) => r.id) } } });
      return tx.questionSolution.update({
        where: { id: solutionId },
        data: {
          content: dto.content.trim(),
          method: dto.method?.trim() || null,
          editedAt: new Date(),
          ...(whiteboard !== undefined ? { whiteboard: whiteboard ?? Prisma.DbNull } : {}),
        },
        select: solutionSelect,
      });
    });
    return this.view(row, userId, false);
  }

  async remove(userId: string, questionId: string, solutionId: string) {
    await this.ownSolution(userId, questionId, solutionId);
    const images = await this.prisma.questionSolutionImage.findMany({ where: { solutionId }, select: { storageKey: true } });
    await this.prisma.questionSolution.delete({ where: { id: solutionId } });
    await this.storage.remove(images.map((i) => i.storageKey));
  }

  async revisions(userId: string, questionId: string, solutionId: string) {
    await this.visibleSolution(userId, questionId, solutionId);
    return this.prisma.questionSolutionRevision.findMany({ where: { solutionId }, orderBy: { createdAt: 'desc' }, select: { id: true, content: true, method: true, createdAt: true } });
  }

  async vote(userId: string, questionId: string, solutionId: string, helpful: boolean) {
    const solution = await this.visibleSolution(userId, questionId, solutionId);
    if (solution.userId === userId) throw new BadRequestException('Você não pode avaliar a sua própria resolução.');
    await this.prisma.$transaction(async (tx) => {
      if (helpful) {
        const created = await tx.questionSolutionVote.createMany({ data: [{ solutionId, userId }], skipDuplicates: true });
        if (created.count) await tx.questionSolution.update({ where: { id: solutionId }, data: { helpfulCount: { increment: 1 } } });
      } else {
        const removed = await tx.questionSolutionVote.deleteMany({ where: { solutionId, userId } });
        if (removed.count) await tx.questionSolution.update({ where: { id: solutionId }, data: { helpfulCount: { decrement: 1 } } });
      }
    });
    const row = await this.prisma.questionSolution.findUniqueOrThrow({ where: { id: solutionId }, select: solutionSelect });
    return this.view(row, userId, helpful);
  }

  async report(userId: string, questionId: string, solutionId: string, dto: ContentReportDto) {
    const solution = await this.visibleSolution(userId, questionId, solutionId);
    if (solution.userId === userId) throw new BadRequestException('Para corrigir a sua resolução, edite-a.');
    if (!(await this.limits.allow('content-report', userId, REPORTS_PER_DAY, 24 * 60 * 60_000))) {
      throw new HttpException('Você enviou muitas denúncias hoje. Tente amanhã.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const open = await this.prisma.contentReport.findFirst({ where: { reporterId: userId, solutionId, status: ReportStatus.OPEN }, select: { id: true } });
    if (open) throw new ConflictException('Você já denunciou esta resolução. A equipe vai analisar.');
    const hidden = await this.prisma.$transaction(async (tx) => {
      await tx.contentReport.create({ data: { reporterId: userId, solutionId, reason: dto.reason, details: dto.details?.trim() || null } });
      const reporters = await tx.contentReport.findMany({ where: { solutionId, status: ReportStatus.OPEN }, distinct: ['reporterId'], select: { reporterId: true } });
      const hide = reporters.length >= HIDE_AFTER_REPORTS && solution.status === SolutionStatus.PUBLISHED;
      await tx.questionSolution.update({ where: { id: solutionId }, data: { reportCount: reporters.length, ...(hide ? { status: SolutionStatus.HIDDEN } : {}) } });
      return hide;
    });
    if (hidden) {
      await this.notifications?.notify([solution.userId], {
        kind: 'SOLUTION_HIDDEN',
        title: 'Sua resolução foi ocultada até a revisão',
        body: 'Outros estudantes apontaram problemas. A equipe da LUMINA vai analisar.',
        link: `/app/questoes?question=${questionId}`,
      });
    }
    return { reported: true, hidden };
  }

  async addImage(userId: string, questionId: string, solutionId: string, dto: FigureUploadDto) {
    await this.ownSolution(userId, questionId, solutionId);
    const count = await this.prisma.questionSolutionImage.count({ where: { solutionId } });
    if (count >= MAX_SOLUTION_IMAGES) throw new BadRequestException(`Uma resolução pode ter até ${MAX_SOLUTION_IMAGES} imagens.`);
    let checked;
    try {
      checked = checkCaptureImage(dto.dataBase64, undefined, { minSide: 24 });
    } catch (error) {
      if (error instanceof CaptureImageError) throw new BadRequestException(error.message);
      throw error;
    }
    const id = randomUUID();
    const storageKey = `solutions/${userId}/${solutionId}/${id}.${extensionOf(checked.mimeType)}`;
    await this.storage.put(storageKey, checked.bytes, checked.mimeType);
    return this.prisma.questionSolutionImage.create({
      data: { id, solutionId, storageKey, mimeType: checked.mimeType, sizeBytes: checked.bytes.length, position: count + 1 },
      select: { id: true, mimeType: true, position: true },
    });
  }

  async removeImage(userId: string, questionId: string, solutionId: string, imageId: string) {
    await this.ownSolution(userId, questionId, solutionId);
    const image = await this.prisma.questionSolutionImage.findFirst({ where: { id: imageId, solutionId } });
    if (!image) throw new NotFoundException('Imagem não encontrada.');
    await this.prisma.questionSolutionImage.delete({ where: { id: imageId } });
    await this.storage.remove([image.storageKey]);
  }

  async imageFile(userId: string, questionId: string, solutionId: string, imageId: string) {
    await this.visibleSolution(userId, questionId, solutionId);
    const image = await this.prisma.questionSolutionImage.findFirst({ where: { id: imageId, solutionId } });
    if (!image) throw new NotFoundException('Imagem não encontrada.');
    return { data: await this.storage.get(image.storageKey), mimeType: image.mimeType };
  }

  /**
   * A LuminIA aponta possíveis inconsistências na resolução do próprio autor.
   * Não certifica nada; gasta uma mensagem da LuminIA do plano.
   */
  async aiReview(userId: string, questionId: string, solutionId: string) {
    const solution = await this.ownSolution(userId, questionId, solutionId);
    const question = await this.questions.findAccessible(userId, questionId);
    if (!this.ai) throw new HttpException('A LuminIA não está configurada neste ambiente.', HttpStatus.SERVICE_UNAVAILABLE);
    const run = async () => {
      const result = await withAiOperation({ feature: 'SOLUTION_REVIEW', userId }, () =>
        this.ai!.generateStructured({
          system: AI_REVIEW_SYSTEM,
          prompt: `Questão:\n${question.stem.slice(0, 6000)}\n\n${question.alternatives.map((a, i) => `${String.fromCharCode(65 + i)}) ${a.text}`).join('\n')}\n\nResolução do estudante${solution.method ? ` (método: ${solution.method})` : ''}:\n${solution.content.slice(0, 12000)}`,
          maxTokens: 900,
          timeoutMs: 60_000,
          temperature: 0.2,
        }),
      );
      if (!result?.text?.trim()) throw new HttpException('A LuminIA não respondeu agora. Tente de novo em instantes.', HttpStatus.SERVICE_UNAVAILABLE);
      return result.text.trim();
    };
    const text = this.planUsage ? await this.planUsage.withQuota(userId, PlanFeature.LUMINIA_MESSAGE, run) : await run();
    return { comments: text, notice: 'Comentários automáticos da LuminIA. Eles não garantem que a resolução está certa ou errada.' };
  }

  // ---------------------------------------------------------------------------
  // Moderação (gestores do banco)
  // ---------------------------------------------------------------------------

  async listReports(userId: string, status: string | undefined) {
    await this.assertModerator(userId);
    const where: Prisma.ContentReportWhereInput = status && status !== 'ALL' ? { status: status as ReportStatus } : { status: ReportStatus.OPEN };
    const rows = await this.prisma.contentReport.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        reason: true,
        details: true,
        status: true,
        resolutionNote: true,
        createdAt: true,
        reporter: { select: { profile: { select: { firstName: true } } } },
        question: { select: { id: true, stem: true } },
        solution: { select: { id: true, questionId: true, content: true, method: true, status: true, reportCount: true, user: { select: { profile: { select: { firstName: true } } } } } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      reason: r.reason,
      details: r.details,
      status: r.status,
      resolutionNote: r.resolutionNote,
      createdAt: r.createdAt,
      reporter: firstName(r.reporter.profile?.firstName),
      question: r.question ? { id: r.question.id, excerpt: r.question.stem.slice(0, 200) } : null,
      solution: r.solution
        ? { id: r.solution.id, questionId: r.solution.questionId, content: r.solution.content, method: r.solution.method, status: r.solution.status, reportCount: r.solution.reportCount, author: firstName(r.solution.user.profile?.firstName) }
        : null,
    }));
  }

  async moderateReport(userId: string, reportId: string, dto: ModerateReportDto) {
    await this.assertModerator(userId);
    const report = await this.prisma.contentReport.findUnique({ where: { id: reportId }, select: { id: true, solutionId: true } });
    if (!report) throw new NotFoundException('Denúncia não encontrada.');
    const now = new Date();
    const solutionStatus =
      dto.solutionAction === 'HIDE' ? SolutionStatus.HIDDEN : dto.solutionAction === 'REMOVE' ? SolutionStatus.REMOVED : dto.solutionAction === 'RESTORE' ? SolutionStatus.PUBLISHED : null;
    if (solutionStatus && !report.solutionId) throw new BadRequestException('Esta denúncia não é sobre uma resolução.');
    await this.prisma.$transaction(async (tx) => {
      // Uma decisão sobre a resolução fecha todas as denúncias abertas dela.
      const where: Prisma.ContentReportWhereInput = solutionStatus ? { solutionId: report.solutionId, status: ReportStatus.OPEN } : { id: reportId };
      await tx.contentReport.updateMany({ where, data: { status: dto.status, resolvedById: userId, resolvedAt: now, resolutionNote: dto.note?.trim() || null } });
      if (solutionStatus && report.solutionId) {
        await tx.questionSolution.update({
          where: { id: report.solutionId },
          data: { status: solutionStatus, moderatedById: userId, moderationNote: dto.note?.trim() || null, ...(solutionStatus === SolutionStatus.PUBLISHED ? { reportCount: 0 } : {}) },
        });
      }
    });
    return { id: reportId, status: dto.status };
  }

  async listContributions(userId: string, status: string | undefined) {
    await this.assertModerator(userId);
    const rows = await this.prisma.questionContribution.findMany({
      where: status && status !== 'ALL' ? { status: status as Prisma.EnumContributionStatusFilter['equals'] } : { status: 'PENDING_REVIEW' },
      orderBy: { createdAt: 'asc' },
      take: 100,
      select: {
        id: true,
        status: true,
        sourceKind: true,
        sourceDeclaration: true,
        rightsBasis: true,
        duplicatesJson: true,
        reviewNote: true,
        createdAt: true,
        reviewedAt: true,
        bankQuestionId: true,
        user: { select: { profile: { select: { firstName: true } } } },
        bankQuestion: { select: { stem: true, type: true, subject: true, status: true } },
      },
    });
    return rows.map((r) => ({ ...r, user: undefined, author: firstName(r.user.profile?.firstName), bankQuestion: r.bankQuestion ? { ...r.bankQuestion, stem: r.bankQuestion.stem.slice(0, 240) } : null }));
  }

  // ---------------------------------------------------------------------------

  private async assertModerator(userId: string) {
    const bank = await this.access.getBankWorkspace();
    if (!bank) throw new NotFoundException('Banco central de questões não encontrado.');
    await this.access.assertCanManage(userId, bank.id);
  }

  /** Resolução que o usuário pode ver (publicada, ou dele). */
  private async visibleSolution(userId: string, questionId: string, solutionId: string) {
    await this.questions.findAccessible(userId, questionId);
    const solution = await this.prisma.questionSolution.findFirst({ where: { id: solutionId, questionId } });
    if (!solution || (solution.status !== SolutionStatus.PUBLISHED && solution.userId !== userId)) throw new NotFoundException('Resolução não encontrada.');
    return solution;
  }

  private async ownSolution(userId: string, questionId: string, solutionId: string) {
    const solution = await this.visibleSolution(userId, questionId, solutionId);
    if (solution.userId !== userId) throw new ForbiddenException('Só o autor pode alterar esta resolução.');
    return solution;
  }

  /** Cópia do quadro branco do aluno nesta questão (só o desenho, sem imagens embutidas). */
  private async whiteboardCopy(userId: string, questionId: string): Promise<Prisma.InputJsonValue | null> {
    const note = await this.prisma.whiteboardNote.findUnique({ where: { userId_questionId: { userId, questionId } }, select: { scene: true } });
    if (!note) throw new BadRequestException('Você ainda não tem anotações no quadro branco desta questão.');
    const scene = note.scene as { elements?: unknown[]; appState?: Record<string, unknown> };
    const copy = { elements: Array.isArray(scene.elements) ? scene.elements : [], appState: { viewBackgroundColor: scene.appState?.viewBackgroundColor ?? '#ffffff' } };
    if (JSON.stringify(copy).length > MAX_WHITEBOARD_BYTES) throw new BadRequestException('O quadro branco está grande demais para anexar. Simplifique o desenho.');
    return copy as Prisma.InputJsonValue;
  }

  private view(row: SolutionRow, userId: string, votedByMe: boolean) {
    return {
      id: row.id,
      questionId: row.questionId,
      content: row.content,
      method: row.method,
      whiteboard: row.whiteboard,
      status: row.status,
      helpfulCount: row.helpfulCount,
      editedAt: row.editedAt,
      createdAt: row.createdAt,
      revisions: row._count.revisions,
      images: row.images,
      author: firstName(row.user.profile?.firstName),
      kind: 'STUDENT_CONTRIBUTION' as const,
      mine: row.userId === userId,
      votedByMe,
    };
  }
}

/** Só o primeiro nome do autor aparece para outros estudantes. */
function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] || 'Estudante';
}
