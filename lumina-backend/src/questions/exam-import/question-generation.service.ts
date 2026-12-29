import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, QuestionRevisionAction, QuestionSourceType, QuestionStatus, QuestionType } from '@prisma/client';
import { withAiOperation, withAiUsage } from '../../ai/ai-usage';
import { AiService } from '../../ai/ai.service';
import { PrismaService } from '../../database/prisma.service';
import { textSimilarity } from '../capture/capture-duplicates';
import { ExamBankService } from '../exam-bank/exam-bank.service';
import { publishProblems } from '../exam-bank/exam-bank.rules';
import { GenerateBankQuestionsDto } from './question-generation.dto';
import {
  GENERATION_PROMPT_VERSION,
  GENERATION_SYSTEM,
  GeneratedQuestion,
  generationPrompt,
  parseGenerated,
  parseVerification,
  rejection,
  StyleExample,
  topicTrends,
  VERIFY_SYSTEM,
  verifyPrompt,
} from './question-generation.schema';

/** Questões reais que entram como exemplo de estilo. */
const STYLE_EXAMPLES = 3;
/** Quantas questões do banco entram na conferência de semelhança. */
const SIMILARITY_POOL = 600;

/** O que fica guardado na questão gerada (metadados). */
export interface GeneratedMeta {
  by: 'LuminIA';
  styleOf: { seriesId: string; name: string };
  promptVersion: string;
  model: string | null;
  verifierModel: string | null;
  verifyConfidence: number;
  maxSimilarity: number;
  exampleIds: string[];
  requestedBy: string;
}

/**
 * Questões geradas pela LuminIA "no estilo de" um exame (docs/IMPORTACAO_PROVAS.md).
 * Publicadas direto quando passam nas conferências automáticas (decisão de
 * 08/12/2026): segunda leitura que resolve sem o gabarito e semelhança com
 * as questões reais. A origem fica "Gerada pela LuminIA", nunca oficial.
 */
@Injectable()
export class QuestionGenerationService {
  private readonly logger = new Logger(QuestionGenerationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bank: ExamBankService,
    @Optional() private readonly ai?: AiService,
  ) {}

  /** Assuntos mais cobrados nas provas oficiais do exame, nos últimos `years` anos. */
  async trends(userId: string, seriesId: string, years = 5) {
    const bankId = await this.bank.bankId(userId);
    const series = await this.prisma.examSeries.findUnique({ where: { id: seriesId }, select: { id: true, name: true, examName: true } });
    if (!series) throw new NotFoundException('Exame não encontrado.');
    const since = new Date().getFullYear() - Math.min(Math.max(1, years), 20) + 1;
    const rows = await this.prisma.question.findMany({
      where: this.officialWhere(bankId, seriesId, since),
      select: { year: true, subject: true, topic: true },
    });
    return { series, since, ...topicTrends(rows) };
  }

  /** Uma geração é uma operação: a criação e as verificações contam juntas. */
  async generate(userId: string, dto: GenerateBankQuestionsDto) {
    return withAiOperation({ feature: 'QUESTION_GENERATION', userId }, () => this.generateInOperation(userId, dto));
  }

  private async generateInOperation(userId: string, dto: GenerateBankQuestionsDto) {
    const bankId = await this.bank.bankId(userId);
    if (!this.ai) throw new BadRequestException('A geração por IA não está configurada neste ambiente.');
    const series = await this.prisma.examSeries.findUnique({ where: { id: dto.seriesId }, select: { id: true, name: true, examName: true } });
    if (!series) throw new NotFoundException('Exame não encontrado.');
    const subject = dto.subject.trim();
    const topic = dto.topic?.trim() || null;

    // Estilo: questões reais do exame na disciplina (e no assunto, quando há).
    const official = await this.prisma.question.findMany({
      where: { ...this.officialWhere(bankId, series.id, 0), subject: { equals: subject, mode: 'insensitive' }, type: QuestionType.MULTIPLE_CHOICE },
      select: { id: true, stem: true, topic: true, status: true, alternatives: { select: { text: true }, orderBy: { position: 'asc' } } },
      orderBy: { year: 'desc' },
      take: SIMILARITY_POOL,
    });
    const sameTopic = topic ? official.filter((q) => q.topic.toLowerCase() === topic.toLowerCase()) : [];
    const pool = (sameTopic.length ? sameTopic : official).filter((q) => q.status === QuestionStatus.PUBLISHED || q.stem.length > 40);
    const examples = shuffle(pool).slice(0, STYLE_EXAMPLES);
    const alternatives = mostCommon(official.map((q) => q.alternatives.length).filter((n) => n >= 4 && n <= 5)) ?? 5;

    const generation = await withAiUsage({ feature: 'QUESTION_GENERATION', userId }, () =>
      this.ai!.generateStructured({
        system: GENERATION_SYSTEM,
        prompt: generationPrompt({
          examName: series.examName,
          subject,
          topic,
          difficulty: dto.difficulty ?? null,
          count: dto.count,
          alternatives,
          examples: examples.map<StyleExample>((q) => ({ stem: q.stem.replace(/!\[[^\]]*\]\([^)]*\)/g, '[figura]'), alternatives: q.alternatives.map((a) => a.text) })),
        }),
        maxTokens: 12000,
        timeoutMs: 150_000,
        temperature: 0.8,
      }),
    );
    if (!generation?.text?.trim()) throw new BadRequestException('A geração por IA não está disponível agora. Tente de novo em instantes.');
    let parsed: ReturnType<typeof parseGenerated>;
    try {
      parsed = parseGenerated(generation.text, alternatives);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }

    // Semelhança: com as reais da disciplina e com as já geradas.
    const generatedBefore = await this.prisma.question.findMany({
      where: { workspaceId: bankId, sourceType: QuestionSourceType.GENERATED, subject: { equals: subject, mode: 'insensitive' }, parentId: null },
      select: { stem: true },
      orderBy: { createdAt: 'desc' },
      take: SIMILARITY_POOL,
    });
    const compareWith = [...official.map((q) => q.stem), ...generatedBefore.map((q) => q.stem)];

    const published: { id: string; topic: string | null; excerpt: string }[] = [];
    const rejected: { excerpt: string; reason: string }[] = parsed.discarded.map((reason) => ({ excerpt: '', reason }));
    // A conferência de cada questão vai em paralelo (cabe no tempo de uma chamada).
    const checks = await Promise.all(
      parsed.questions.map(async (q) => {
        const similarity = Math.max(0, ...compareWith.map((stem) => textSimilarity(q.stem, stem)));
        const verify = await withAiUsage({ feature: 'QUESTION_GENERATION', userId }, () =>
          this.ai!.generateStructured({ system: VERIFY_SYSTEM, prompt: verifyPrompt(q), maxTokens: 1500, timeoutMs: 90_000, temperature: 0 }),
        ).catch(() => null);
        const verification = parseVerification(verify?.text ?? '');
        return { q, similarity, verification, verifierModel: verify?.model ?? null };
      }),
    );
    const accepted: string[] = [];
    for (const { q, similarity, verification, verifierModel } of checks) {
      const reason = rejection(q, verification, Math.max(similarity, ...accepted.map((stem) => textSimilarity(q.stem, stem))));
      if (reason) {
        rejected.push({ excerpt: excerpt(q.stem), reason });
        continue;
      }
      try {
        const id = await this.publish(userId, bankId, q, subject, topic, {
          by: 'LuminIA',
          styleOf: { seriesId: series.id, name: series.examName },
          promptVersion: GENERATION_PROMPT_VERSION,
          model: generation.model ?? null,
          verifierModel,
          verifyConfidence: verification.confidence,
          maxSimilarity: Math.round(similarity * 1000) / 1000,
          exampleIds: examples.map((e) => e.id),
          requestedBy: userId,
        });
        accepted.push(q.stem);
        published.push({ id, topic: q.topic ?? topic, excerpt: excerpt(q.stem) });
      } catch (error) {
        this.logger.warn(`Questão gerada não gravou: ${(error as Error).message}`);
        rejected.push({ excerpt: excerpt(q.stem), reason: (error as Error).message.slice(0, 200) });
      }
    }
    return { series: { id: series.id, name: series.examName }, requested: dto.count, published, rejected, examplesUsed: examples.length };
  }

  /** Grava e publica: a questão passou nas conferências e na regra de publicação do banco. */
  private async publish(userId: string, bankId: string, q: GeneratedQuestion, subject: string, topic: string | null, meta: GeneratedMeta): Promise<string> {
    const alternatives = q.alternatives.map((text, i) => ({ text, isCorrect: i + 1 === q.correct }));
    const problems = publishProblems({ stem: q.stem, subject, type: QuestionType.MULTIPLE_CHOICE, alternatives, answerData: null });
    if (problems.length) throw new Error(problems.join(' '));
    return this.prisma.$transaction(async (tx) => {
      const id = await this.bank.insertQuestion(
        tx,
        userId,
        bankId,
        {
          type: QuestionType.MULTIPLE_CHOICE,
          stem: q.stem,
          subject,
          topic: q.topic ?? topic ?? undefined,
          difficulty: q.difficulty,
          explanation: q.explanation,
          alternatives,
        },
        QuestionRevisionAction.CREATED,
        {
          status: QuestionStatus.DRAFT,
          sourceType: QuestionSourceType.GENERATED,
          sourceName: 'LuminIA',
          metadata: { generated: meta } as unknown as Prisma.InputJsonValue,
          note: `Gerada pela LuminIA no estilo do exame ${meta.styleOf.name}.`,
        },
      );
      const now = new Date();
      await tx.question.update({ where: { id }, data: { status: QuestionStatus.PUBLISHED, publishedAt: now } });
      await tx.questionRevision.create({
        data: {
          questionId: id,
          authorId: userId,
          action: QuestionRevisionAction.STATUS_CHANGED,
          changes: { status: { from: QuestionStatus.DRAFT, to: QuestionStatus.PUBLISHED } },
          note: `Publicada após a conferência automática (resposta confirmada com ${Math.round(meta.verifyConfidence * 100)}% de confiança; semelhança máxima ${Math.round(meta.maxSimilarity * 100)}%).`,
        },
      });
      return id;
    });
  }

  private officialWhere(bankId: string, seriesId: string, sinceYear: number): Prisma.QuestionWhereInput {
    return {
      workspaceId: bankId,
      parentId: null,
      sourceType: QuestionSourceType.OFFICIAL,
      status: { notIn: [QuestionStatus.ARCHIVED, QuestionStatus.REJECTED] },
      examRef: { seriesId },
      ...(sinceYear ? { year: { gte: sinceYear } } : {}),
    };
  }
}

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function mostCommon(values: number[]): number | null {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

const excerpt = (stem: string) => stem.replace(/\s+/g, ' ').slice(0, 160);
