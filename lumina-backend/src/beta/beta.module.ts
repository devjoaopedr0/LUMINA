/**
 * Beta fechado, Fase 3 (docs/BETA_OBSERVABILIDADE.md):
 * - POST /events: marcos de uso que a tela manda (lista fechada, sem texto livre);
 * - POST /feedback: o botão "Enviar feedback";
 * - GET /admin/beta/metrics, GET /admin/feedback, PATCH /admin/feedback/:id: só ADMIN.
 */
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SharedLimitsService } from '../common/shared-limits.service';
import { PrismaService } from '../database/prisma.service';
import { UserWithProfile } from '../users/users.repository';
import {
  type BetaMetrics,
  buildBetaMetrics,
  cleanEventProps,
  excludedDomains,
  FUNNEL_STEPS,
  type FunnelStep,
  PRODUCT_EVENTS,
  type ProductEventName,
} from './beta-metrics';

const STUDENT_TYPES = ['STUDENT_INDEPENDENT', 'STUDENT_INSTITUTION'] as const;
const HOUR = 3600_000;
const DAY = 24 * HOUR;

export const FEEDBACK_KINDS = ['BUG', 'IDEA', 'PRAISE', 'OTHER'] as const;
export const FEEDBACK_STATUSES = ['NEW', 'READ', 'DONE'] as const;

function requireAdmin(user: UserWithProfile, what: string) {
  if (user.accountType !== 'ADMIN') throw new ForbiddenException(`Só a administração da Lumina vê ${what}.`);
}

const clampDays = (raw: string | undefined, fallback: number) => {
  const parsed = Math.trunc(Number(raw ?? fallback));
  return Number.isFinite(parsed) ? Math.min(180, Math.max(7, parsed)) : fallback;
};

// ------------------------------------------------------------------ DTOs

export class ProductEventDto {
  @ApiProperty({ enum: PRODUCT_EVENTS })
  @IsIn(PRODUCT_EVENTS)
  name!: ProductEventName;

  @ApiPropertyOptional({ description: '{ step?: identificador curto, page?: caminho da tela }' })
  @IsOptional()
  @IsObject()
  props?: Record<string, unknown>;
}

const tidy = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class FeedbackDto {
  @ApiProperty({ enum: FEEDBACK_KINDS })
  @IsIn(FEEDBACK_KINDS, { message: 'Escolha o tipo do feedback.' })
  kind!: (typeof FEEDBACK_KINDS)[number];

  @ApiProperty({ maxLength: 2000 })
  @Transform(tidy)
  @IsString()
  @MinLength(3, { message: 'Escreva o que aconteceu ou o que você sugere.' })
  @MaxLength(2000, { message: 'Use até 2.000 caracteres.' })
  message!: string;

  @ApiPropertyOptional({ description: 'Caminho da tela, sem parâmetros.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  page?: string;
}

export class FeedbackStatusDto {
  @ApiProperty({ enum: FEEDBACK_STATUSES })
  @IsIn(FEEDBACK_STATUSES)
  status!: (typeof FEEDBACK_STATUSES)[number];
}

// -------------------------------------------------------------- Serviços

@Injectable()
export class ProductEventsService {
  private readonly logger = new Logger(ProductEventsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: SharedLimitsService,
  ) {}

  /** Grava um marco. Nunca falha para quem chamou: o uso do app vem antes da medição. */
  async track(userId: string, name: ProductEventName, rawProps?: unknown): Promise<void> {
    if (!(await this.limits.allow('product-events', userId, 300, HOUR))) return;
    const props = cleanEventProps(rawProps);
    await this.prisma.productEvent
      .create({ data: { userId, name, ...(props ? { props } : {}) } })
      .catch((error: unknown) => this.logger.warn(`Nao foi possivel registrar o evento: ${error instanceof Error ? error.message : String(error)}`));
  }
}

@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: SharedLimitsService,
  ) {}

  async create(userId: string, dto: FeedbackDto) {
    if (!(await this.limits.allow('feedback', userId, 10, HOUR))) {
      throw new HttpException('Você mandou muitos feedbacks seguidos. Tente de novo daqui a pouco.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const page = cleanEventProps({ page: dto.page })?.page ?? null;
    const saved = await this.prisma.feedback.create({ data: { userId, kind: dto.kind, message: dto.message, page }, select: { id: true, createdAt: true } });
    return saved;
  }

  async list(status?: string) {
    const where = status && (FEEDBACK_STATUSES as readonly string[]).includes(status) ? { status } : {};
    const [items, counts] = await Promise.all([
      this.prisma.feedback.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: {
          id: true,
          createdAt: true,
          kind: true,
          message: true,
          page: true,
          status: true,
          handledAt: true,
          user: { select: { email: true, accountType: true, profile: { select: { firstName: true, lastName: true } } } },
        },
      }),
      this.prisma.feedback.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return {
      items: items.map(({ user, ...item }) => ({
        ...item,
        author: user ? { name: [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ') || null, email: user.email, accountType: user.accountType } : null,
      })),
      counts: Object.fromEntries(FEEDBACK_STATUSES.map((s) => [s, counts.find((c) => c.status === s)?._count._all ?? 0])),
    };
  }

  async setStatus(id: string, adminId: string, status: (typeof FEEDBACK_STATUSES)[number]) {
    const found = await this.prisma.feedback.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw new NotFoundException('Feedback não encontrado.');
    return this.prisma.feedback.update({
      where: { id },
      data: { status, handledAt: status === 'NEW' ? null : new Date(), handledById: status === 'NEW' ? null : adminId },
      select: { id: true, status: true, handledAt: true },
    });
  }
}

@Injectable()
export class BetaMetricsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private notTestAccount(): Prisma.UserWhereInput {
    const domains = excludedDomains(this.config.get<string>('BETA_METRICS_EXCLUDE_DOMAINS'));
    return { NOT: domains.flatMap((d) => [{ email: { endsWith: `@${d}` } }, { email: { endsWith: `.${d}` } }]) };
  }

  async metrics(days: number, now = new Date()): Promise<BetaMetrics> {
    const since = new Date(now.getTime() - days * DAY);
    const studentWhere: Prisma.UserWhereInput = { accountType: { in: [...STUDENT_TYPES] }, ...this.notTestAccount() };
    const students = await this.prisma.user.findMany({ where: { ...studentWhere, createdAt: { gte: since } }, select: { id: true, createdAt: true } });
    const ids = students.map((s) => s.id);
    const inIds = { userId: { in: ids } };

    const toMap = (rows: { userId: string | null; _min: { createdAt?: Date | null; submittedAt?: Date | null } }[]) =>
      new Map(rows.flatMap((r) => {
        const at = r._min.createdAt ?? r._min.submittedAt;
        return r.userId && at ? [[r.userId, at] as const] : [];
      }));

    const [questions, simulations, essays, schedules, luminia, activityRows, eventRows, activeUsers] = await Promise.all([
      this.prisma.questionAttempt.groupBy({ by: ['userId'], where: inIds, _min: { createdAt: true } }),
      this.prisma.simulationSubmission.groupBy({ by: ['userId'], where: inIds, _min: { submittedAt: true } }),
      this.prisma.essay.groupBy({ by: ['userId'], where: inIds, _min: { createdAt: true } }),
      this.prisma.studySchedule.groupBy({ by: ['userId'], where: inIds, _min: { createdAt: true } }),
      this.prisma.aiUsageEvent.groupBy({ by: ['userId'], where: { ...inIds, feature: 'LUMINIA_CHAT' }, _min: { createdAt: true } }),
      ids.length ? this.prisma.accessLog.findMany({ where: { ...inIds, createdAt: { gte: since } }, select: { userId: true, bucket: true } }) : [],
      this.prisma.$queryRaw<{ name: string; users: bigint }[]>(Prisma.sql`
        SELECT name, count(DISTINCT user_id) AS users FROM product_events WHERE created_at >= ${since} GROUP BY name`),
      this.prisma.accessLog.groupBy({ by: ['userId'], where: { createdAt: { gte: new Date(now.getTime() - 30 * DAY) } }, _max: { createdAt: true } }),
    ]);

    // Uso recente: só alunos de verdade (sem equipe nem contas de teste).
    const recentIds = activeUsers.map((a) => a.userId);
    const realStudents = recentIds.length
      ? new Set((await this.prisma.user.findMany({ where: { ...studentWhere, id: { in: recentIds } }, select: { id: true } })).map((u) => u.id))
      : new Set<string>();
    const weekAgo = now.getTime() - 7 * DAY;
    const active = {
      last30: activeUsers.filter((a) => realStudents.has(a.userId)).length,
      last7: activeUsers.filter((a) => realStudents.has(a.userId) && (a._max.createdAt?.getTime() ?? 0) >= weekAgo).length,
    };

    const activity = new Map<string, Date[]>();
    for (const row of activityRows) activity.set(row.userId, [...(activity.get(row.userId) ?? []), row.bucket]);

    const firsts = Object.fromEntries(FUNNEL_STEPS.map((step) => [step, new Map<string, Date>()])) as Record<FunnelStep, Map<string, Date>>;
    firsts.question = toMap(questions);
    firsts.simulation = toMap(simulations);
    firsts.essay = toMap(essays);
    firsts.schedule = toMap(schedules);
    firsts.luminia = toMap(luminia);

    return buildBetaMetrics({
      now,
      days,
      students,
      firsts,
      activity,
      events: eventRows.map((e) => ({ name: e.name, users: Number(e.users) })),
      active,
    });
  }
}

// ----------------------------------------------------------- Controllers

@ApiTags('beta')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller()
export class BetaController {
  constructor(
    private readonly events: ProductEventsService,
    private readonly feedback: FeedbackService,
    private readonly metrics: BetaMetricsService,
  ) {}

  @Post('events')
  @HttpCode(HttpStatus.NO_CONTENT)
  async track(@CurrentUser() user: UserWithProfile, @Body() dto: ProductEventDto): Promise<void> {
    await this.events.track(user.id, dto.name, dto.props);
  }

  @Post('feedback')
  sendFeedback(@CurrentUser() user: UserWithProfile, @Body() dto: FeedbackDto) {
    return this.feedback.create(user.id, dto);
  }

  @Get('admin/feedback')
  listFeedback(@CurrentUser() user: UserWithProfile, @Query('status') status?: string) {
    requireAdmin(user, 'os feedbacks');
    return this.feedback.list(status);
  }

  @Patch('admin/feedback/:id')
  setFeedbackStatus(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FeedbackStatusDto) {
    requireAdmin(user, 'os feedbacks');
    return this.feedback.setStatus(id, user.id, dto.status);
  }

  @Get('admin/beta/metrics')
  betaMetrics(@CurrentUser() user: UserWithProfile, @Query('days') days?: string) {
    requireAdmin(user, 'as métricas do beta');
    return this.metrics.metrics(clampDays(days, 30));
  }
}

@Module({
  controllers: [BetaController],
  providers: [ProductEventsService, FeedbackService, BetaMetricsService],
  exports: [ProductEventsService],
})
export class BetaModule {}
