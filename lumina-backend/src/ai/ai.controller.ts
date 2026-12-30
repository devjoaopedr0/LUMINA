import { Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { withAiOperation } from './ai-usage';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { QuestionsService } from '../questions/questions.service';
import { ScheduleInsightsService } from '../schedules/schedule-insights.service';
import { ScoreEstimateService } from '../schedules/score-estimate.service';
import { UserWithProfile } from '../users/users.repository';
import { AiChatRequestDto, AiChatResponseDto } from './ai.dto';
import { AiService } from './ai.service';
import { PlanUsageService } from '../plans/plan-usage.service';
import { VideoLessonsService } from './video-lessons.service';
import { AiUsageReportService } from './ai-usage-report.service';
import { TaskLesson, TopicLessonsService } from './topic-lessons.service';
import { fallbackWeeklyComment, weeklySummaryContext } from '../schedules/schedule-weekly-summary';
import { luminiaSystemPrompt } from './luminia-persona';
import { SOCRATIC_GENERAL_CONTEXT, socraticTurnContext } from './socratic-tutor';
import { priorHistory } from './chat-history';
import { StudentContextService } from './student-context';

@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai')
export class AiController {
  constructor(
    private readonly aiService: AiService,
    private readonly scheduleInsights: ScheduleInsightsService,
    private readonly lessons: TopicLessonsService,
    private readonly scoreEstimates: ScoreEstimateService,
    private readonly questionsService: QuestionsService,
    private readonly planUsage: PlanUsageService,
    private readonly videoLessons: VideoLessonsService,
    private readonly usageReport: AiUsageReportService,
    private readonly studentContext: StudentContextService,
  ) {}

  @Post('chat')
  async chat(
    @CurrentUser() user: UserWithProfile,
    @Body() dto: AiChatRequestDto,
  ): Promise<AiChatResponseDto> {
    const socratic = dto.mode === 'SOCRATIC';
    // Só as falas anteriores: a mensagem atual vai à parte (chat-history.ts).
    const history = priorHistory(dto.history, dto.message);
    const isStudent = user.accountType === 'STUDENT_INDEPENDENT' || user.accountType === 'STUDENT_INSTITUTION';
    // Tarefa de outro aluno (ou inexistente) e questão inacessível simplesmente
    // não viram contexto: a conversa continua, sem revelar que o item existe.
    const [explanation, questionContext, aboutStudent] = await Promise.all([
      dto.scheduleTaskId
        ? this.scheduleInsights.explainTask(user.id, dto.scheduleTaskId)
        : Promise.resolve(null),
      dto.questionId
        ? this.questionsService.tutorContext(
            user.id,
            dto.questionId,
            socratic ? 'SOCRATIC' : 'DIRECT',
          )
        : Promise.resolve(null),
      isStudent ? this.studentContext.forUser(user.id) : Promise.resolve(null),
    ]);
    const context = [
      aboutStudent,
      explanation?.context,
      questionContext,
      socratic && !questionContext && !explanation?.context
        ? SOCRATIC_GENERAL_CONTEXT
        : null,
      socratic ? socraticTurnContext(history) : null,
    ]
      .filter((part): part is string => Boolean(part))
      .join('\n\n');
    // Cada mensagem conta no limite diário do plano; se a IA falhar, a
    // mensagem volta para o aluno.
    return this.planUsage.withQuota(user.id, 'LUMINIA_MESSAGE', () =>
      withAiOperation({ feature: 'LUMINIA_CHAT', userId: user.id }, () => this.aiService.sendMessage({ ...dto, history }, context || undefined, user.profile?.firstName)),
    );
  }

  /**
   * Videoaulas do YouTube para um assunto, no nível do aluno (pelo domínio no
   * tópico). Sem YOUTUBE_API_KEY, devolve só o link da busca.
   */
  @Get('videos')
  videos(
    @CurrentUser() user: UserWithProfile,
    @Query('topicId') topicId?: string,
    @Query('topic') topic?: string,
    @Query('subject') subject?: string,
  ) {
    if (topicId && !/^[0-9a-f-]{36}$/i.test(topicId)) throw new NotFoundException('Assunto não encontrado.');
    return this.videoLessons.forUser(user.id, { topicId, topic, subject });
  }

  /** Resumo de teoria do tópico da tarefa (gerado na primeira abertura). */
  @Get('lessons/task/:taskId')
  async taskLesson(
    @CurrentUser() user: UserWithProfile,
    @Param('taskId', ParseUUIDPipe) taskId: string,
  ): Promise<TaskLesson> {
    const lesson = await this.lessons.lessonForTask(user.id, taskId);
    if (!lesson) throw new NotFoundException('Essa tarefa não tem um tópico com resumo.');
    return lesson;
  }

  /**
   * Comentário da LuminIA sobre a semana de estudos. Os fatos vêm do resumo
   * montado no servidor; sem provedor de IA (ou com ele fora do ar) sai um
   * comentário fixo com os mesmos fatos, para a tela nunca ficar vazia.
   */
  @Get('weekly-comment')
  async weeklyComment(
    @CurrentUser() user: UserWithProfile,
    @Query('date') date?: string,
  ): Promise<{ comment: string; source: 'AI' | 'FALLBACK' }> {
    const summary = await this.scheduleInsights.weeklySummary(user.id, date ? new Date(date) : new Date());
    if (!summary) throw new NotFoundException('Você ainda não tem um cronograma.');
    const estimate = await this.scoreEstimates.forUser(user.id);
    try {
      const comment = await withAiOperation({ feature: 'WEEKLY_COMMENT', userId: user.id }, () => this.aiService.generateText({
        system: `${luminiaSystemPrompt(user.profile?.firstName)}\n\n${weeklySummaryContext(summary, estimate.average ? estimate.message : null)}`,
        prompt: 'Como foi a minha semana de estudos?',
      }));
      if (comment) return { comment, source: 'AI' };
    } catch {
      // Cai no comentário fixo abaixo.
    }
    return { comment: fallbackWeeklyComment(summary), source: 'FALLBACK' };
  }

  /**
   * Custo da IA (só administração): tokens gravados em ai_usage_events,
   * com custo por função, por modelo e por aluno ativo. `days` de 1 a 365.
   */
  @Get('usage')
  usage(@CurrentUser() user: UserWithProfile, @Query('days') days?: string) {
    if (user.accountType !== 'ADMIN') throw new ForbiddenException('Só a administração da Lumina vê o custo da IA.');
    const parsed = Math.trunc(Number(days ?? 30));
    return this.usageReport.report(Number.isFinite(parsed) ? Math.min(365, Math.max(1, parsed)) : 30);
  }
}
