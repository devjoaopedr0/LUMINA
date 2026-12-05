import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, UnprocessableEntityException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { AccountType, PersonalGoal } from '@prisma/client';
import { IsIn, IsInt, IsOptional, IsString, Matches } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../database/prisma.service';
import { UserWithProfile } from '../users/users.repository';
import { daysLeft, GOAL_METRICS, GOAL_PERIODS, GOAL_RULES, goalWindow, studyProgress, validateGoal, windowRange, type GoalMetric, type GoalWindow } from './goal-rules';

const STUDENT_TYPES: AccountType[] = [AccountType.STUDENT_INDEPENDENT, AccountType.STUDENT_INSTITUTION];

export class CreateGoalDto {
  @ApiProperty({ enum: GOAL_METRICS })
  @IsIn(GOAL_METRICS)
  metric!: GoalMetric;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  target!: number;

  @ApiProperty({ enum: GOAL_PERIODS, description: 'WEEKLY recomeça toda segunda; CUSTOM usa as datas.' })
  @IsIn(GOAL_PERIODS)
  period!: (typeof GOAL_PERIODS)[number];

  @ApiPropertyOptional({ example: '2026-12-07' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-12-20' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string;
}

export interface GoalView {
  id: string;
  metric: GoalMetric;
  target: number;
  period: string;
  start: string;
  end: string;
  progress: number;
  done: boolean;
  daysLeft: number;
  /** CUSTOM que já terminou. */
  finished: boolean;
}

@Injectable()
export class GoalsService {
  constructor(private readonly prisma: PrismaService) {}

  private assertStudent(user: UserWithProfile) {
    if (!STUDENT_TYPES.includes(user.accountType)) throw new ForbiddenException('Metas pessoais são para alunos.');
  }

  async list(user: UserWithProfile, now = new Date()): Promise<GoalView[]> {
    this.assertStudent(user);
    const goals = await this.prisma.personalGoal.findMany({ where: { userId: user.id, archivedAt: null }, orderBy: { createdAt: 'asc' } });
    return Promise.all(goals.map((goal) => this.view(goal, now)));
  }

  async create(user: UserWithProfile, dto: CreateGoalDto, now = new Date()): Promise<GoalView> {
    this.assertStudent(user);
    const custom = dto.period === 'CUSTOM';
    const input = { metric: dto.metric, target: dto.target, period: dto.period, startDate: custom ? dto.startDate ?? null : null, endDate: custom ? dto.endDate ?? null : null };
    const problem = validateGoal(input, now);
    if (problem) throw new UnprocessableEntityException(problem);
    const active = await this.prisma.personalGoal.count({ where: { userId: user.id, archivedAt: null } });
    if (active >= GOAL_RULES.maxActive) throw new UnprocessableEntityException(`Você pode ter até ${GOAL_RULES.maxActive} metas ao mesmo tempo. Encerre uma para criar outra.`);
    const goal = await this.prisma.personalGoal.create({ data: { userId: user.id, ...input } });
    return this.view(goal, now);
  }

  async archive(user: UserWithProfile, id: string): Promise<void> {
    this.assertStudent(user);
    const { count } = await this.prisma.personalGoal.updateMany({ where: { id, userId: user.id, archivedAt: null }, data: { archivedAt: new Date() } });
    if (!count) throw new NotFoundException('Meta não encontrada.');
  }

  private async view(goal: PersonalGoal, now: Date): Promise<GoalView> {
    const window = goalWindow(goal, now);
    const metric = goal.metric as GoalMetric;
    const progress = await this.progress(goal.userId, metric, window);
    return {
      id: goal.id,
      metric,
      target: goal.target,
      period: goal.period,
      start: window.start,
      end: window.end,
      progress,
      done: progress >= goal.target,
      daysLeft: daysLeft(window, now),
      finished: goal.period === 'CUSTOM' && now >= windowRange(window).to,
    };
  }

  /** Quanto o aluno já fez no período, a partir dos registros do app. */
  private async progress(userId: string, metric: GoalMetric, window: GoalWindow): Promise<number> {
    const { from, to } = windowRange(window);
    if (metric === 'STUDY_MINUTES' || metric === 'STUDY_DAYS') {
      const logs = await this.prisma.studyTimeLog.findMany({ where: { userId, endTime: { gte: from, lt: to } }, select: { endTime: true, durationMinutes: true } });
      const { minutes, days } = studyProgress(logs, window);
      return metric === 'STUDY_MINUTES' ? minutes : days;
    }
    if (metric === 'QUESTIONS') {
      const [attempts, simulations] = await Promise.all([
        this.prisma.questionAttempt.count({ where: { userId, createdAt: { gte: from, lt: to } } }),
        this.prisma.simulationSubmission.aggregate({ where: { userId, submittedAt: { gte: from, lt: to } }, _sum: { total: true } }),
      ]);
      return attempts + (simulations._sum.total ?? 0);
    }
    // Redações corrigidas no período: cada redação conta uma vez, mesmo corrigida de novo.
    const usages = await this.prisma.essayCorrectionUsage.findMany({ where: { userId, createdAt: { gte: from, lt: to } }, select: { id: true, essayId: true } });
    return new Set(usages.map((u) => u.essayId ?? u.id)).size;
  }
}

@ApiTags('goals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('goals')
export class GoalsController {
  constructor(private readonly service: GoalsService) {}

  @Get()
  @ApiOperation({ summary: 'Metas ativas do aluno, com o progresso do período.' })
  list(@CurrentUser() user: UserWithProfile) {
    return this.service.list(user);
  }

  @Post()
  @ApiOperation({ summary: 'Cria uma meta pessoal (até 5 ativas).' })
  create(@CurrentUser() user: UserWithProfile, @Body() dto: CreateGoalDto) {
    return this.service.create(user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Encerra uma meta. Ela sai da lista; o histórico de estudo não muda.' })
  archive(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.archive(user, id);
  }
}

@Module({
  controllers: [GoalsController],
  providers: [GoalsService],
})
export class GoalsModule {}
