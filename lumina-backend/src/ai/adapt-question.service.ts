import { BadGatewayException, BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { QuestionDifficulty } from '@prisma/client';
import { QuestionResponseDto } from '../questions/dto/question-response.dto';
import { MIN_VERIFY_CONFIDENCE, parseVerification, VERIFY_SYSTEM, verifyPrompt } from '../questions/exam-import/question-generation.schema';
import { AdaptationSource, QuestionsService } from '../questions/questions.service';
import {
  ADAPT_QUESTION_PROMPT_VERSION,
  ADAPT_QUESTION_SYSTEM,
  AdaptedQuestion,
  adaptedDifficulty,
  buildAdaptQuestionPrompt,
  foreignImages,
  parseAdaptedQuestion,
  SavedGoal,
} from './adapt-question';
import { AdaptQuestionDto, SaveAdaptedQuestionDto } from './adapt-question.dto';
import { withAiOperation, withAiUsage } from './ai-usage';
import { AiService } from './ai.service';

export interface AdaptationPreview {
  goal: SavedGoal;
  original: { id: string; stem: string; explanation: string | null; difficulty: QuestionDifficulty; exam: string; year: number | null; alternatives: { text: string; isCorrect: boolean; explanation: string }[] };
  adapted: AdaptedQuestion & { difficulty: QuestionDifficulty };
  hasImage: boolean;
  /** Segunda leitura, que resolve a questão sem ver o gabarito. */
  check: { status: 'OK' | 'WARNING' | 'SKIPPED'; note: string | null };
}

/**
 * Adaptação de questões pelo professor: `preview` pede a proposta à IA e não
 * grava nada; `save` grava a versão que o professor conferiu, no espaço
 * pessoal dele. A questão original nunca muda.
 */
@Injectable()
export class AdaptQuestionService {
  private readonly logger = new Logger(AdaptQuestionService.name);

  constructor(
    private readonly ai: AiService,
    private readonly questions: QuestionsService,
  ) {}

  preview(userId: string, dto: AdaptQuestionDto): Promise<AdaptationPreview> {
    // A proposta e a conferência do gabarito contam como uma operação só.
    return withAiOperation({ feature: 'QUESTION_ADAPTATION', userId }, () => this.previewInOperation(userId, dto));
  }

  private async previewInOperation(userId: string, dto: AdaptQuestionDto): Promise<AdaptationPreview> {
    const source = await this.questions.adaptationSource(userId, dto.questionId);
    let result: Awaited<ReturnType<AiService['generateStructured']>>;
    try {
      result = await withAiUsage({ feature: 'QUESTION_ADAPTATION', userId }, () =>
        this.ai.generateStructured({
          system: ADAPT_QUESTION_SYSTEM,
          prompt: buildAdaptQuestionPrompt(source, dto.goal, dto.note?.trim() || undefined),
          maxTokens: 5000,
          timeoutMs: 60_000,
          temperature: 0.3,
        }),
      );
    } catch (error) {
      this.logger.warn(`Falha ao adaptar questão: ${error instanceof Error ? error.message : String(error)}`);
      throw new BadGatewayException('A LuminIA não conseguiu adaptar a questão agora. Tente novamente em instantes.');
    }
    if (!result) throw new ServiceUnavailableException('A adaptação de questões precisa de um provedor de IA configurado.');

    let adapted: AdaptedQuestion;
    try {
      adapted = parseAdaptedQuestion(result.text, source, dto.goal);
    } catch (error) {
      this.logger.warn(`Resposta inválida ao adaptar questão: ${error instanceof Error ? error.message : String(error)}`);
      throw new BadGatewayException('A LuminIA devolveu uma adaptação com defeito. Tente de novo.');
    }

    return {
      goal: dto.goal,
      original: this.original(source),
      adapted: { ...adapted, difficulty: adaptedDifficulty(source.difficulty, dto.goal) },
      hasImage: source.hasImage,
      check: source.hasImage ? { status: 'SKIPPED', note: 'A LuminIA não vê a figura. Confira se o texto continua de acordo com ela.' } : await this.verify(userId, adapted),
    };
  }

  /** Edição direta, sem IA: o rascunho começa igual à original, com o gabarito. */
  async manual(userId: string, questionId: string): Promise<AdaptationPreview> {
    const source = await this.questions.adaptationSource(userId, questionId);
    const original = this.original(source);
    return {
      goal: 'MANUAL',
      original,
      adapted: { stem: original.stem, explanation: original.explanation ?? '', difficulty: original.difficulty, alternatives: original.alternatives, changes: '' },
      hasImage: source.hasImage,
      check: { status: 'SKIPPED', note: null },
    };
  }

  private original(source: AdaptationSource): AdaptationPreview['original'] {
    return {
      id: source.id,
      stem: source.stem,
      explanation: source.explanation,
      difficulty: source.difficulty,
      exam: source.exam,
      year: source.year,
      alternatives: source.alternatives.map((a) => ({ text: a.text, isCorrect: a.isCorrect, explanation: a.explanation ?? '' })),
    };
  }

  /** Só avisa: quem decide é o professor. Falha aqui não derruba a proposta. */
  private async verify(userId: string, adapted: AdaptedQuestion): Promise<AdaptationPreview['check']> {
    const unchecked = { status: 'SKIPPED' as const, note: 'Não foi possível conferir o gabarito automaticamente. Resolva a questão antes de usar.' };
    try {
      const result = await withAiUsage({ feature: 'QUESTION_ADAPTATION', userId }, () =>
        this.ai.generateStructured({
          system: VERIFY_SYSTEM,
          prompt: verifyPrompt({ stem: adapted.stem, alternatives: adapted.alternatives.map((a) => a.text) }),
          maxTokens: 1500,
          timeoutMs: 25_000,
          temperature: 0,
        }),
      );
      if (!result) return unchecked;
      const verification = parseVerification(result.text);
      const correct = adapted.alternatives.findIndex((a) => a.isCorrect) + 1;
      if (verification.answer === null) return unchecked;
      if (verification.answer !== correct) {
        return { status: 'WARNING', note: `Ao resolver de novo, a LuminIA chegou à alternativa ${String.fromCharCode(64 + verification.answer)}, e não à ${String.fromCharCode(64 + correct)}. Confira o gabarito.` };
      }
      if (verification.defect) return { status: 'WARNING', note: `Ponto a conferir: ${verification.defect}` };
      if (verification.confidence < MIN_VERIFY_CONFIDENCE) return { status: 'WARNING', note: 'A LuminIA não ficou segura da resposta. Resolva a questão antes de usar.' };
      return { status: 'OK', note: null };
    } catch {
      return unchecked;
    }
  }

  async save(userId: string, dto: SaveAdaptedQuestionDto): Promise<QuestionResponseDto> {
    const source = await this.questions.adaptationSource(userId, dto.questionId);
    if (foreignImages(source, dto).length) throw new BadRequestException('A adaptação só pode usar as imagens da questão original.');
    const content = (q: Pick<SaveAdaptedQuestionDto, 'stem' | 'difficulty' | 'alternatives'> & { explanation: string | null }) =>
      JSON.stringify([q.stem.trim(), (q.explanation ?? '').trim(), q.difficulty, q.alternatives.map((a) => [a.text.trim(), a.isCorrect])]);
    if (content(dto) === content({ ...source, alternatives: this.original(source).alternatives })) throw new BadRequestException('A questão ainda está igual à original.');
    const manual = dto.goal === 'MANUAL';
    return this.questions.createGeneratedQuestion(userId, {
      sourceQuestionId: source.id,
      subject: source.subject,
      topic: source.topic,
      subjectId: source.subjectId,
      topicId: source.topicId,
      difficulty: dto.difficulty,
      stem: dto.stem,
      explanation: dto.explanation,
      alternatives: dto.alternatives,
      adaptedFrom: { exam: source.exam, year: source.year, imageUrl: source.imageUrl },
      metadata: {
        generator: manual ? 'TEACHER' : 'LUMINIA',
        generatedFromQuestionId: source.id,
        ...(manual ? {} : { promptVersion: ADAPT_QUESTION_PROMPT_VERSION }),
        generatedAt: new Date().toISOString(),
        reviewStatus: 'TEACHER_REVIEWED',
        // As figuras continuam guardadas na questão de onde vieram.
        adaptation: { goal: dto.goal, assetsFrom: source.assetsFrom },
      },
    });
  }
}
