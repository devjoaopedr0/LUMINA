import { Controller, ForbiddenException, Get, Injectable, Module, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccountType, EssayCorrectionStatus, TopicMasteryStatus } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../database/prisma.service';
import { currentWeek, windowRange } from '../goals/goal-rules';
import { dayKey } from '../groups/group-rules';
import { UserWithProfile } from '../users/users.repository';
import { achievements, activeDays, countPerDay, levelFor, minutesPerDay, streaks, weeklyMissions, xpFrom, XP_RULES, type Achievement, type LevelInfo, type Mission, type XpBreakdown } from './gamification-rules';

const STUDENT_TYPES: AccountType[] = [AccountType.STUDENT_INDEPENDENT, AccountType.STUDENT_INSTITUTION];
/** Janela para a sequência de dias: um ano basta para a maior sequência. */
const STREAK_LOOKBACK_DAYS = 400;

export interface GamificationView {
  xp: XpBreakdown;
  level: LevelInfo;
  streak: { current: number; longest: number; activeToday: boolean };
  week: { start: string; end: string; missions: Mission[] };
  achievements: Achievement[];
  rules: typeof XP_RULES;
}

@Injectable()
export class GamificationService {
  constructor(private readonly prisma: PrismaService) {}

  async me(user: UserWithProfile, now = new Date()): Promise<GamificationView> {
    if (!STUDENT_TYPES.includes(user.accountType)) throw new ForbiddenException('Conquistas e nível são para alunos.');
    const userId = user.id;
    const week = currentWeek(now);
    const { from: weekFrom, to: weekTo } = windowRange(week);
    const since = new Date(now.getTime() - STREAK_LOOKBACK_DAYS * 86_400_000);
    const inWeek = (d: Date) => d >= weekFrom && d < weekTo;

    const [attempts, correctAttempts, simulations, logs, recentAttempts, essayUsages, flashcards, weekFlashcards, mastered, bestEssay, weakTopics] = await Promise.all([
      this.prisma.questionAttempt.count({ where: { userId } }),
      this.prisma.questionAttempt.count({ where: { userId, isCorrect: true } }),
      this.prisma.simulationSubmission.findMany({ where: { userId }, select: { total: true, correct: true, submittedAt: true } }),
      this.prisma.studyTimeLog.findMany({ where: { userId }, select: { endTime: true, durationMinutes: true } }),
      this.prisma.questionAttempt.findMany({ where: { userId, createdAt: { gte: since } }, select: { createdAt: true } }),
      this.prisma.essayCorrectionUsage.findMany({ where: { userId }, select: { id: true, essayId: true, createdAt: true } }),
      this.prisma.flashcardReview.count({ where: { userId } }),
      this.prisma.flashcardReview.count({ where: { userId, reviewedAt: { gte: weekFrom, lt: weekTo } } }),
      this.prisma.topicMastery.count({ where: { userId, status: TopicMasteryStatus.DOMINADO } }),
      this.prisma.essayCorrection.aggregate({ where: { status: EssayCorrectionStatus.COMPLETED, essay: { userId } }, _max: { totalScore: true } }),
      this.prisma.topicMasteryHistory.findMany({ where: { userId, status: TopicMasteryStatus.PRECISA_REFORCO }, distinct: ['topicId'], select: { topicId: true } }),
    ]);

    const recovered = weakTopics.length
      ? await this.prisma.topicMastery.count({ where: { userId, status: TopicMasteryStatus.DOMINADO, topicId: { in: weakTopics.map((t) => t.topicId) } } })
      : 0;

    const minutesByDay = minutesPerDay(logs);
    const simulationQuestions = simulations.reduce((sum, s) => sum + s.total, 0);
    const simulationCorrect = simulations.reduce((sum, s) => sum + s.correct, 0);
    // Cada redação conta uma vez, mesmo corrigida de novo.
    const essayKey = (u: { id: string; essayId: string | null }) => u.essayId ?? u.id;
    const essays = new Set(essayUsages.map(essayKey)).size;

    const xp = xpFrom({
      questionsAnswered: attempts + simulationQuestions,
      questionsCorrect: correctAttempts + simulationCorrect,
      minutesByDay,
      simulationsSubmitted: simulations.length,
      essaysCorrected: essays,
      flashcardsReviewed: flashcards,
    });

    // Questões por dia: banco + simulados (todas as questões contam no dia da entrega).
    const questionsByDay = countPerDay(recentAttempts.map((a) => a.createdAt));
    for (const s of simulations) {
      if (s.submittedAt < since) continue;
      const day = dayKey(s.submittedAt);
      questionsByDay.set(day, (questionsByDay.get(day) ?? 0) + s.total);
    }
    const days = activeDays(minutesByDay, questionsByDay);
    const streak = streaks(days, now);

    const weekDays = [...days].filter((d) => d >= week.start && d <= week.end).length;
    const missions = weeklyMissions({
      studyDays: weekDays,
      questions: recentAttempts.filter((a) => inWeek(a.createdAt)).length + simulations.filter((s) => inWeek(s.submittedAt)).reduce((sum, s) => sum + s.total, 0),
      simulations: simulations.filter((s) => inWeek(s.submittedAt)).length,
      flashcards: weekFlashcards,
      essays: new Set(essayUsages.filter((u) => inWeek(u.createdAt)).map(essayKey)).size,
    });

    return {
      xp,
      level: levelFor(xp.total),
      streak,
      week: { ...week, missions },
      achievements: achievements({
        questionsAnswered: attempts + simulationQuestions,
        longestStreak: streak.longest,
        topicsMastered: mastered,
        topicsRecovered: recovered,
        bestEssayScore: bestEssay._max.totalScore,
        simulationsSubmitted: simulations.length,
      }),
      rules: XP_RULES,
    };
  }
}

@ApiTags('gamification')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('gamification')
export class GamificationController {
  constructor(private readonly service: GamificationService) {}

  @Get('me')
  @ApiOperation({ summary: 'XP, nível, sequência, missões da semana e conquistas do aluno. Só dele, sem ranking.' })
  me(@CurrentUser() user: UserWithProfile) {
    return this.service.me(user);
  }
}

@Module({
  controllers: [GamificationController],
  providers: [GamificationService],
})
export class GamificationModule {}
