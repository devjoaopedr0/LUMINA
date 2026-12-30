import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, QuestionRevisionAction, QuestionSourceType, QuestionStatus } from '@prisma/client';
import { withAiOperation } from '../../ai/ai-usage';
import { AiService } from '../../ai/ai.service';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { ExamBankService, matchesMime } from '../exam-bank/exam-bank.service';
import { AnswerKeyReadDto, ExamFigureUploadDto, PageUploadDto, StartImportDto } from './exam-import.dto';
import {
  ANSWER_KEY_SYSTEM,
  answerKeyPrompt,
  commonPageWords,
  coverageWarning,
  EXAM_PAGE_PROMPT_VERSION,
  EXAM_PAGE_SYSTEM,
  ExamPageFigure,
  ExamPageReading,
  examPagePrompt,
  figureMarker,
  MAX_EXAM_PAGES,
  PageCoverage,
  pageCoverage,
  PageSlot,
  parseAnswerKeyReading,
  orphanFigureMarkers,
  parseExamPage,
  pendingWarnings,
  questionTexts,
  toBankDraft,
} from './exam-page-schema';

/** Leitura parada há mais que isso (a função caiu no meio): pode ser lida de novo. */
const STALE_READING_MS = 6 * 60_000;
const MAX_PAGE_BYTES = 2_500_000;
const MAX_FIGURE_BYTES = 2 * 1024 * 1024;
const STORAGE_PREFIX = 'storage:';

export type PageReadStatus = 'PENDING' | 'READING' | 'DONE' | 'FAILED';

/** O que fica guardado da leitura de cada questão (metadados da questão). */
export interface ExamImportMeta {
  paperId: string;
  pageNumber: number;
  promptVersion: string;
  model: string;
  confidence: number;
  needsReview: boolean;
  warnings: string[];
  figures: (ExamPageFigure & { assetId?: string })[];
}

/** Erro do provedor de IA: a página fica como FALHOU e pode ser lida de novo. */
class ReadError extends Error {}

/**
 * Importação de provas em PDF (docs/IMPORTACAO_PROVAS.md).
 *
 * O navegador transforma cada página do PDF em imagem e extrai o texto (o
 * PDF inteiro não passa pela API). A LuminIA lê uma página por chamada, com
 * a anterior e a seguinte ao lado; cada questão vira um rascunho OFICIAL
 * ligado ao caderno. As figuras são recortadas no navegador pela caixa que
 * a leitura indica e entram no lugar do marcador [Figura N]. O gabarito
 * oficial preenche a resposta. Nada é publicado sem a revisão da equipe.
 */
@Injectable()
export class ExamImportService {
  private readonly logger = new Logger(ExamImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bank: ExamBankService,
    private readonly storage: StorageService,
    @Optional() private readonly ai?: AiService,
  ) {}

  // ---------------------------------------------------------------------------
  // Situação
  // ---------------------------------------------------------------------------

  async status(userId: string, paperId: string) {
    await this.bank.bankId(userId);
    const paper = await this.paper(paperId);
    const [pages, links] = await Promise.all([
      this.prisma.examPaperPage.findMany({
        where: { paperId },
        orderBy: { pageNumber: 'asc' },
        select: { pageNumber: true, readStatus: true, readError: true, readAt: true, readJson: true, dimensionsJson: true },
      }),
      this.prisma.examPaperQuestion.findMany({
        where: { paperId },
        orderBy: { number: 'asc' },
        select: {
          number: true,
          pageNumber: true,
          question: {
            select: {
              id: true, status: true, type: true, answerStatus: true, subject: true, topic: true, stem: true, metadata: true,
              alternatives: { select: { isCorrect: true, text: true } },
            },
          },
        },
      }),
    ]);
    const meta = (paper.metadataJson ?? {}) as { import?: { totalPages?: number; fileName?: string; sourceUrl?: string } };
    return {
      paper: {
        id: paper.id,
        examId: paper.examId,
        examName: paper.exam.name,
        year: paper.year,
        edition: paper.edition,
        bookletName: paper.bookletName,
        bookletColor: paper.bookletColor,
        language: paper.language,
        status: paper.status,
        pdfUrl: paper.pdfUrl,
        totalPages: meta.import?.totalPages ?? null,
        fileName: meta.import?.fileName ?? null,
        answerKey: (paper.gabaritoJson ?? null) as Record<string, number | null> | null,
      },
      pages: pages.map((p) => {
        const reading = (p.readJson ?? null) as { questionNumbers?: number[]; skipped?: string[]; notes?: string | null; coverage?: PageCoverage | null } | null;
        return {
          pageNumber: p.pageNumber,
          readStatus: this.effectiveStatus(p.readStatus, p.readAt),
          readError: p.readError,
          readAt: p.readAt,
          dimensions: p.dimensionsJson,
          questionNumbers: reading?.questionNumbers ?? [],
          skipped: reading?.skipped ?? [],
          notes: reading?.notes ?? null,
          // Parte do texto do PDF que não entrou em nenhuma questão (conferência da leitura).
          coverageWarning: reading?.coverage?.flagged ? coverageWarning(reading.coverage) : null,
        };
      }),
      questions: links.map((link) => {
        const importMeta = this.importMeta(link.question.metadata);
        // Feita: já recortada, ou o marcador dela não está mais no enunciado nem nas alternativas (a equipe resolveu à mão).
        const texts = [link.question.stem, ...link.question.alternatives.map((a) => a.text)];
        const known = importMeta?.figures ?? [];
        const figures = [
          ...known.map((f) => ({
            ...f,
            alternative: f.alternative ?? null,
            done: Boolean(f.assetId) || !texts.some((text) => figureMarker(f.index).test(text)),
          })),
          // Marcador sem figura registrada: pendente, sem caixa (recorte à mão).
          ...orphanFigureMarkers(texts, known.map((f) => f.index)).map((index) => ({
            index,
            pageNumber: link.pageNumber,
            box: null,
            description: `Figura ${index}`,
            required: true,
            kind: 'figura',
            alternative: null,
            done: false,
          })),
        ];
        // O aviso "recorte a figura" deixa de valer quando todas estão recortadas
        // (com marcador no texto, conta mesmo a que a leitura não marcou como necessária);
        // sem outro aviso, a questão não precisa mais de conferência.
        const figuresDone = figures.every((f) => f.done);
        const warnings = pendingWarnings(importMeta?.warnings ?? [], figuresDone);
        return {
          number: link.number,
          pageNumber: link.pageNumber,
          questionId: link.question.id,
          status: link.question.status,
          type: link.question.type,
          answerStatus: link.question.answerStatus,
          hasAnswer: link.question.alternatives.some((a) => a.isCorrect),
          subject: link.question.subject,
          topic: link.question.topic,
          excerpt: link.question.stem.replace(/!\[[^\]]*\]\([^)]*\)/g, '[imagem]').replace(/\s+/g, ' ').slice(0, 160),
          imported: Boolean(importMeta),
          confidence: importMeta?.confidence ?? null,
          needsReview: (importMeta?.needsReview ?? false) && warnings.length > 0,
          warnings,
          figures,
        };
      }),
    };
  }

  // ---------------------------------------------------------------------------
  // Envio do PDF (páginas em imagem)
  // ---------------------------------------------------------------------------

  /** Começa (ou recomeça) a importação: quantas páginas e de onde veio o PDF. */
  async start(userId: string, paperId: string, dto: StartImportDto) {
    await this.bank.bankId(userId);
    const paper = await this.paper(paperId);
    const previous = (paper.metadataJson ?? {}) as Record<string, unknown>;
    const sourceUrl = dto.sourceUrl?.trim() || null;
    await this.prisma.$transaction(async (tx) => {
      await tx.examPaper.update({
        where: { id: paperId },
        data: {
          pdfUrl: sourceUrl ?? paper.pdfUrl,
          metadataJson: {
            ...previous,
            totalPages: dto.totalPages,
            sourceUrl: sourceUrl ?? (previous.sourceUrl as string | undefined) ?? null,
            import: { totalPages: dto.totalPages, fileName: dto.fileName?.trim() || null, sourceUrl, startedAt: new Date().toISOString(), startedBy: userId },
          } as Prisma.InputJsonValue,
        },
      });
      // PDF com menos páginas que o anterior: as páginas que sobraram saem (as questões ficam).
      await tx.examPaperPage.deleteMany({ where: { paperId, pageNumber: { gt: dto.totalPages } } });
    });
    return this.status(userId, paperId);
  }

  async putPage(userId: string, paperId: string, pageNumber: number, dto: PageUploadDto) {
    await this.bank.bankId(userId);
    const paper = await this.paper(paperId);
    const total = this.totalPages(paper.metadataJson);
    if (!total) throw new BadRequestException('Comece a importação informando o PDF.');
    if (pageNumber < 1 || pageNumber > total) throw new BadRequestException(`A prova tem ${total} páginas.`);
    const bytes = Buffer.from(dto.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    if (!bytes.length || bytes.length > MAX_PAGE_BYTES) throw new BadRequestException('A imagem da página está vazia ou grande demais.');
    if (!matchesMime(bytes, dto.mimeType)) throw new BadRequestException('O arquivo não é um JPEG.');
    const key = `exam-papers/${paperId}/page-${String(pageNumber).padStart(3, '0')}.jpg`;
    await this.storage.put(key, bytes, dto.mimeType);
    const fields = {
      imageUrl: `${STORAGE_PREFIX}${key}`,
      dimensionsJson: { width: dto.width, height: dto.height },
      textContent: dto.text?.trim() || null,
      readStatus: 'PENDING',
      readError: null,
      readJson: Prisma.DbNull,
      readAt: null,
    };
    await this.prisma.examPaperPage.upsert({
      where: { paperId_pageNumber: { paperId, pageNumber } },
      create: { paperId, pageNumber, ...fields },
      update: fields,
    });
    return { pageNumber, readStatus: 'PENDING' as PageReadStatus };
  }

  async pageImage(userId: string, paperId: string, pageNumber: number): Promise<Buffer> {
    await this.bank.bankId(userId);
    const page = await this.prisma.examPaperPage.findUnique({ where: { paperId_pageNumber: { paperId, pageNumber } }, select: { imageUrl: true } });
    if (!page?.imageUrl.startsWith(STORAGE_PREFIX)) throw new NotFoundException('Página não encontrada.');
    return this.storage.get(page.imageUrl.slice(STORAGE_PREFIX.length));
  }

  // ---------------------------------------------------------------------------
  // Leitura pela LuminIA
  // ---------------------------------------------------------------------------

  /**
   * Lê uma página (com a anterior e a seguinte ao lado) e grava as questões
   * que começam nela como rascunhos do caderno. Rascunho que ninguém editou
   * é substituído; o que a equipe já mexeu fica como está.
   */
  async readPage(userId: string, paperId: string, pageNumber: number) {
    const bankId = await this.bank.bankId(userId);
    const paper = await this.paper(paperId);
    const pages = await this.prisma.examPaperPage.findMany({
      where: { paperId, pageNumber: { in: [pageNumber - 1, pageNumber, pageNumber + 1] } },
      select: { pageNumber: true, imageUrl: true, textContent: true },
    });
    if (!pages.some((p) => p.pageNumber === pageNumber)) throw new NotFoundException('Envie a imagem da página antes de ler.');

    // Reserva a página: duas leituras ao mesmo tempo gravariam a mesma questão duas vezes.
    const now = new Date();
    const claimed = await this.prisma.examPaperPage.updateMany({
      where: {
        paperId,
        pageNumber,
        OR: [{ readStatus: { not: 'READING' } }, { readAt: { lt: new Date(now.getTime() - STALE_READING_MS) } }, { readAt: null }],
      },
      data: { readStatus: 'READING', readError: null, readAt: now },
    });
    if (!claimed.count) throw new ConflictException('Esta página já está sendo lida.');

    try {
      if (!this.ai) throw new ReadError('A leitura por IA não está configurada neste ambiente.');
      const order: { slot: PageSlot; offset: number }[] = [
        { slot: 'ANTERIOR', offset: -1 },
        { slot: 'ATUAL', offset: 0 },
        { slot: 'SEGUINTE', offset: 1 },
      ];
      const slots = order
        .map(({ slot, offset }) => ({ slot, page: pages.find((p) => p.pageNumber === pageNumber + offset) }))
        .filter((s): s is { slot: PageSlot; page: (typeof pages)[number] } => Boolean(s.page?.imageUrl.startsWith(STORAGE_PREFIX)));
      const images = await Promise.all(
        slots.map(async (s) => `data:image/jpeg;base64,${(await this.storage.get(s.page.imageUrl.slice(STORAGE_PREFIX.length))).toString('base64')}`),
      );
      const result = await withAiOperation({ feature: 'EXAM_IMPORT', userId }, () =>
        this.ai!.generateStructured({
          system: EXAM_PAGE_SYSTEM,
          prompt: examPagePrompt(slots.map((s) => ({ slot: s.slot, pageNumber: s.page.pageNumber, text: s.page.textContent }))),
          images,
          maxTokens: 16000,
          timeoutMs: 200_000,
          temperature: 0,
        }),
      );
      if (!result?.text?.trim()) throw new ReadError('A leitura por IA não está disponível agora. Tente de novo em instantes.');
      const reading = parseExamPage(result.text, slots.map((s) => ({ slot: s.slot, pageNumber: s.page.pageNumber })));
      const coverage = await this.checkCoverage(paperId, pageNumber, pages.find((p) => p.pageNumber === pageNumber)?.textContent ?? null, reading);
      const notes = [reading.notes, coverage?.flagged ? coverageWarning(coverage) : null].filter(Boolean).join(' ') || null;
      const outcome = await this.saveQuestions(userId, bankId, paper, pageNumber, reading, result.model ?? 'desconhecido');
      await this.prisma.examPaperPage.update({
        where: { paperId_pageNumber: { paperId, pageNumber } },
        data: {
          readStatus: 'DONE',
          readError: null,
          readAt: new Date(),
          readJson: {
            promptVersion: EXAM_PAGE_PROMPT_VERSION,
            model: result.model ?? null,
            questionNumbers: reading.questions.map((q) => q.number),
            // Publicada, editada ou já respondida: a leitura nova não mexe nela.
            skipped: [
              ...reading.skipped,
              ...(outcome.kept.length
                ? [`${outcome.kept.length === 1 ? 'Questão' : 'Questões'} ${outcome.kept.join(', ')} já ${outcome.kept.length === 1 ? 'estava' : 'estavam'} no banco e ${outcome.kept.length === 1 ? 'foi mantida' : 'foram mantidas'}.`]
                : []),
            ],
            // O aviso de texto de fora vai em campo próprio; "notes" fica com a observação da IA.
            notes: reading.notes,
            coverage: coverage ? { ...coverage, ratio: Math.round(coverage.ratio * 100) / 100 } : null,
          },
        },
      });
      return { pageNumber, readStatus: 'DONE' as PageReadStatus, ...outcome, skipped: reading.skipped, notes };
    } catch (error) {
      const message = error instanceof ReadError || error instanceof BadRequestException || error instanceof ConflictException
        ? error.message
        : 'A leitura desta página falhou. Tente de novo em instantes.';
      if (!(error instanceof ReadError)) this.logger.warn(`Prova ${paperId}, página ${pageNumber}: leitura falhou: ${(error as Error).message}`);
      await this.prisma.examPaperPage
        .update({ where: { paperId_pageNumber: { paperId, pageNumber } }, data: { readStatus: 'FAILED', readError: message.slice(0, 500), readAt: new Date() } })
        .catch(() => undefined);
      return { pageNumber, readStatus: 'FAILED' as PageReadStatus, error: message, created: [], replaced: [], kept: [], failed: [], skipped: [], notes: null };
    }
  }

  /**
   * Compara o texto do PDF da página com o que a leitura transcreveu. Se uma
   * parte grande ficou de fora, as questões da página ganham o aviso e vão
   * para conferência (docs/IMPORTACAO_PROVAS.md). Conta também as questões da
   * página anterior, que podem continuar nesta.
   */
  private async checkCoverage(paperId: string, pageNumber: number, pageText: string | null, reading: ExamPageReading): Promise<PageCoverage | null> {
    if (!reading.questions.length || !pageText?.trim()) return null;
    const [allPages, previous] = await Promise.all([
      this.prisma.examPaperPage.findMany({ where: { paperId }, select: { textContent: true } }),
      this.prisma.examPaperQuestion.findMany({
        where: { paperId, pageNumber: pageNumber - 1 },
        select: { question: { select: { stem: true, alternatives: { select: { text: true } } } } },
      }),
    ]);
    const covered = [
      ...reading.questions.flatMap((q) => questionTexts(q)),
      ...previous.flatMap((l) => [l.question.stem, ...l.question.alternatives.map((a) => a.text)]),
    ];
    const coverage = pageCoverage(pageText, covered, commonPageWords(allPages.map((p) => p.textContent)));
    if (coverage.flagged) {
      const warning = coverageWarning(coverage);
      for (const question of reading.questions) {
        question.reading.warnings.push(warning);
        question.reading.needsReview = true;
      }
    }
    return coverage;
  }

  private async saveQuestions(
    userId: string,
    bankId: string,
    paper: { id: string; examId: string; pdfUrl: string | null; metadataJson: Prisma.JsonValue },
    pageNumber: number,
    reading: ExamPageReading,
    model: string,
  ) {
    const created: number[] = [];
    const replaced: number[] = [];
    const kept: number[] = [];
    const failed: { number: number; message: string }[] = [];
    const sourceUrl = paper.pdfUrl ?? (((paper.metadataJson ?? {}) as { sourceUrl?: string }).sourceUrl || null);
    for (const question of reading.questions) {
      const dto = { ...toBankDraft(question, { examId: paper.examId, paperId: paper.id, sourceUrl }), pageNumber };
      const meta: ExamImportMeta = {
        paperId: paper.id,
        pageNumber,
        promptVersion: EXAM_PAGE_PROMPT_VERSION,
        model: model.slice(0, 160),
        confidence: question.reading.confidence,
        needsReview: question.reading.needsReview,
        warnings: question.reading.warnings,
        figures: question.figures,
      };
      try {
        await this.prisma.$transaction(async (tx) => {
          const existing = await tx.examPaperQuestion.findUnique({
            where: { paperId_number: { paperId: paper.id, number: question.number } },
            select: { questionId: true, question: { select: { status: true, metadata: true, _count: { select: { attempts: true } } } } },
          });
          if (existing) {
            const edited = await tx.questionRevision.count({ where: { questionId: existing.questionId, action: { not: QuestionRevisionAction.IMPORTED } } });
            const replaceable =
              existing.question.status === QuestionStatus.DRAFT && !edited && !existing.question._count.attempts && Boolean(this.importMeta(existing.question.metadata));
            if (!replaceable) {
              kept.push(question.number);
              return;
            }
            // Rascunho intocado da leitura anterior: sai e entra o novo (figuras e vínculo vão junto).
            await tx.question.delete({ where: { id: existing.questionId } });
          }
          await this.bank.insertQuestion(tx, userId, bankId, dto, QuestionRevisionAction.IMPORTED, {
            status: QuestionStatus.DRAFT,
            sourceType: QuestionSourceType.OFFICIAL,
            answerOptional: true,
            metadata: { examImport: meta } as unknown as Prisma.InputJsonValue,
            note: `Lida do PDF da prova pela LuminIA (página ${pageNumber}).`,
          });
          (existing ? replaced : created).push(question.number);
        });
      } catch (error) {
        failed.push({ number: question.number, message: (error as Error).message.slice(0, 300) });
      }
    }
    return { created, replaced, kept, failed };
  }

  // ---------------------------------------------------------------------------
  // Figuras
  // ---------------------------------------------------------------------------

  /**
   * Figura recortada da página pelo navegador: vira imagem da questão e entra
   * no lugar do marcador [Figura N]. Sem marcador, vai para o fim do enunciado.
   */
  async addFigure(userId: string, paperId: string, number: number, dto: ExamFigureUploadDto) {
    const bankId = await this.bank.bankId(userId);
    const link = await this.prisma.examPaperQuestion.findUnique({
      where: { paperId_number: { paperId, number } },
      select: { question: { select: { id: true, workspaceId: true, stem: true, metadata: true, alternatives: { select: { id: true, text: true }, orderBy: { position: 'asc' } }, _count: { select: { assets: true } } } } },
    });
    if (!link || link.question.workspaceId !== bankId) throw new NotFoundException('Questão não encontrada no caderno.');
    if (link.question._count.assets >= 20) throw new BadRequestException('Limite de 20 imagens por questão.');
    const data = Buffer.from(dto.dataBase64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    if (!data.length || data.length > MAX_FIGURE_BYTES) throw new BadRequestException('A figura está vazia ou passa de 2 MB.');
    if (!matchesMime(data, dto.mimeType)) throw new BadRequestException('O arquivo não é a imagem informada.');
    const meta = this.importMeta(link.question.metadata);
    const alt = (dto.alt?.trim() || meta?.figures.find((f) => f.index === dto.index)?.description || `Figura ${dto.index}`).replace(/[[\]\n]/g, ' ').slice(0, 300);
    return this.prisma.$transaction(async (tx) => {
      const asset = await tx.questionAsset.create({
        data: { questionId: link.question.id, mimeType: dto.mimeType, sizeBytes: data.length, data, alt, kind: 'FIGURE', position: dto.index },
        select: { id: true },
      });
      const markdown = `![${alt}](asset:${asset.id})`;
      const previousAssetId = (meta?.figures.find((f) => f.index === dto.index) as { assetId?: string } | undefined)?.assetId ?? null;
      const placed = placeFigure(link.question.stem, link.question.alternatives, dto.index, markdown, previousAssetId, dto.target ?? null);
      if (placed.alternative) await tx.questionAlternative.update({ where: { id: placed.alternative.id }, data: { text: placed.alternative.text } });
      // O recorte anterior da mesma figura sai: a imagem nova ficou no lugar dele.
      if (previousAssetId && placed.replacedPrevious) await tx.questionAsset.deleteMany({ where: { id: previousAssetId, questionId: link.question.id } });
      const known = meta?.figures ?? [];
      // Figura nova (a leitura não tinha marcado): entra na lista já recortada, com o destino escolhido.
      const figures = known.some((f) => f.index === dto.index)
        ? known.map((f) => (f.index === dto.index ? { ...f, assetId: asset.id } : f))
        : [...known, { index: dto.index, pageNumber: 0, box: null, description: alt, required: false, kind: 'figura', alternative: dto.target && dto.target !== 'STEM' ? dto.target : null, assetId: asset.id }];
      const metadata = { ...((link.question.metadata ?? {}) as object), ...(meta ? { examImport: { ...meta, figures } } : {}) };
      await tx.question.update({ where: { id: link.question.id }, data: { stem: placed.stem, metadata: metadata as Prisma.InputJsonValue } });
      return { assetId: asset.id, markdown, stem: placed.stem, alternativeId: placed.alternative?.id ?? null };
    });
  }

  // ---------------------------------------------------------------------------
  // Gabarito
  // ---------------------------------------------------------------------------

  /** Lê o gabarito oficial em imagem. Não grava: a equipe confere e aplica. */
  async readAnswerKey(userId: string, paperId: string, dto: AnswerKeyReadDto) {
    await this.bank.bankId(userId);
    const paper = await this.paper(paperId);
    if (!this.ai) throw new BadRequestException('A leitura por IA não está configurada neste ambiente.');
    for (const image of dto.images) {
      if (!/^data:image\/(jpeg|png);base64,/.test(image)) throw new BadRequestException('Envie as páginas do gabarito como imagem JPEG ou PNG.');
    }
    const booklet = [paper.bookletName, paper.bookletColor, paper.language].filter(Boolean).join(' · ') || null;
    const result = await withAiOperation({ feature: 'EXAM_IMPORT', userId }, () =>
      this.ai!.generateStructured({ system: ANSWER_KEY_SYSTEM, prompt: answerKeyPrompt(booklet), images: dto.images, maxTokens: 3000, timeoutMs: 120_000, temperature: 0 }),
    );
    if (!result?.text?.trim()) throw new BadRequestException('A leitura por IA não está disponível agora. Tente de novo em instantes.');
    try {
      return parseAnswerKeyReading(result.text);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }
  }

  // ---------------------------------------------------------------------------

  private async paper(paperId: string) {
    const paper = await this.prisma.examPaper.findUnique({ where: { id: paperId }, include: { exam: { select: { id: true, name: true } } } });
    if (!paper) throw new NotFoundException('Caderno não encontrado.');
    return paper;
  }

  private totalPages(metadata: Prisma.JsonValue): number | null {
    const total = ((metadata ?? {}) as { import?: { totalPages?: unknown } }).import?.totalPages;
    return typeof total === 'number' && total >= 1 && total <= MAX_EXAM_PAGES ? total : null;
  }

  private effectiveStatus(status: string, readAt: Date | null): PageReadStatus {
    if (status === 'READING' && readAt && Date.now() - readAt.getTime() > STALE_READING_MS) return 'FAILED';
    return (['PENDING', 'READING', 'DONE', 'FAILED'].includes(status) ? status : 'PENDING') as PageReadStatus;
  }

  private importMeta(metadata: Prisma.JsonValue | null): ExamImportMeta | null {
    const meta = (metadata ?? {}) as { examImport?: ExamImportMeta };
    return meta.examImport && typeof meta.examImport === 'object' && Array.isArray(meta.examImport.figures) ? meta.examImport : null;
  }
}

/** Troca o marcador [Figura N] (em linha própria) pela imagem; sem marcador, a imagem vai para o fim. */
export function insertAsset(stem: string, index: number, markdown: string): string {
  const marker = figureMarker(index);
  if (marker.test(stem)) return stem.replace(marker, `\n\n${markdown}\n\n`).replace(/\n{3,}/g, '\n\n').trim();
  return `${stem.trimEnd()}\n\n${markdown}`;
}

const ALTERNATIVE_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export type FigureTarget = 'STEM' | (typeof ALTERNATIVE_LETTERS)[number];

/** Imagem já recortada antes (`![…](asset:ID)`), para trocar num novo recorte. */
function assetImage(assetId: string): RegExp {
  return new RegExp(String.raw`!\[[^\]]*\]\(asset:${assetId}\)`);
}

/**
 * Onde a figura N entra: na alternativa que tem o marcador (alternativa em
 * imagem), senão no enunciado. Recorte novo da mesma figura troca o anterior
 * no lugar em que estiver, em vez de juntar outra imagem.
 */
export function placeFigure(
  stem: string,
  alternatives: { id: string; text: string }[],
  index: number,
  markdown: string,
  previousAssetId: string | null = null,
  target: FigureTarget | null = null,
): { stem: string; alternative: { id: string; text: string } | null; replacedPrevious: boolean } {
  const tidy = (text: string) => text.replace(/\n{3,}/g, '\n\n').trim();
  const previous = previousAssetId ? assetImage(previousAssetId) : null;
  // Destino escolhido pela equipe (figura que a leitura não marcou).
  if (target && target !== 'STEM') {
    const alt = alternatives[ALTERNATIVE_LETTERS.indexOf(target)];
    if (alt) {
      if (previous?.test(alt.text)) return { stem, alternative: { id: alt.id, text: alt.text.replace(previous, markdown) }, replacedPrevious: true };
      if (figureMarker(index).test(alt.text)) return { stem, alternative: { id: alt.id, text: tidy(alt.text.replace(figureMarker(index), `\n\n${markdown}\n\n`)) }, replacedPrevious: false };
      // Alternativa vazia vira a imagem; com texto, a imagem entra embaixo dele.
      const text = alt.text.trim() ? `${alt.text.trimEnd()}\n\n${markdown}` : markdown;
      return { stem, alternative: { id: alt.id, text }, replacedPrevious: false };
    }
  }
  if (target === 'STEM') {
    if (previous?.test(stem)) return { stem: stem.replace(previous, markdown), alternative: null, replacedPrevious: true };
    return { stem: insertAsset(stem, index, markdown), alternative: null, replacedPrevious: false };
  }
  for (const alt of alternatives) {
    if (figureMarker(index).test(alt.text)) {
      return { stem, alternative: { id: alt.id, text: tidy(alt.text.replace(figureMarker(index), `\n\n${markdown}\n\n`)) }, replacedPrevious: false };
    }
    if (previous?.test(alt.text)) return { stem, alternative: { id: alt.id, text: alt.text.replace(previous, markdown) }, replacedPrevious: true };
  }
  if (previous?.test(stem)) return { stem: stem.replace(previous, markdown), alternative: null, replacedPrevious: true };
  return { stem: insertAsset(stem, index, markdown), alternative: null, replacedPrevious: false };
}
