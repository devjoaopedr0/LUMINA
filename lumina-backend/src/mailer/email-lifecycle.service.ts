import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AccountType, BillingCycle, Prisma, SubscriptionSource, SubscriptionStatus, UserStatus } from '@prisma/client';
import { isServerless } from '../common/serverless';
import { PrismaService } from '../database/prisma.service';
import { NOTIFICATION_RULES, brtDayEnd, brtDayStart } from '../notifications/notification-rules';
import { EMAIL_RULES } from './email-catalog';
import { DAY_MS } from './email-content.service';
import { inSendingWindow } from './email-outbox.service';
import { EmailService } from './email.service';
import { isMondayBrt, lastWeekStart } from './weekly-summary';

const STUDENTS: AccountType[] = [AccountType.STUDENT_INDEPENDENT, AccountType.STUDENT_INSTITUTION];
export const INACTIVE_AFTER_DAYS = 10;
export const INACTIVE_UNTIL_DAYS = 30;
export const EXPIRING_DAYS = 7;
/** No máximo um lembrete de revisão a cada 3 dias. */
const REVIEW_PERIOD_DAYS = 3;

/**
 * E-mails por data: lembrete de revisão, resumo semanal, retorno e fim do
 * Premium. Só escolhe os candidatos e põe na fila. Preferências, limites e a
 * conferência final ficam no processador. Roda uma vez por dia; as chaves
 * únicas impedem repetição se o servidor reiniciar.
 */
@Injectable()
export class EmailLifecycleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailLifecycleService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private lastDay = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailService,
  ) {}

  onModuleInit() {
    if (process.env.VITEST || isServerless() || !this.emails.queueEnabled) return;
    const tick = () => this.run().catch((error) => this.logger.warn(`Automações de e-mail falharam: ${(error as { code?: string }).code ?? (error as Error).name}`));
    this.timer = setInterval(tick, NOTIFICATION_RULES.sweepEveryMinutes * 60_000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<boolean> {
    const day = brtDayStart(now).getTime();
    if (this.running || !this.emails.queueEnabled || !inSendingWindow(now) || this.lastDay === day) return false;
    this.running = true;
    try {
      await this.subscriptions(now);
      // O resumo vem antes: com o limite diário, o primeiro da fila é o que sai.
      if (this.emails.featureEnabled('weeklySummary') && isMondayBrt(now)) await this.weeklySummaries(now);
      if (this.emails.featureEnabled('reengagement')) await this.reengagement(now);
      if (this.emails.featureEnabled('reviewReminders')) await this.reviewReminders(now);
      await this.prisma.emailMessage.deleteMany({
        where: { createdAt: { lt: new Date(now.getTime() - EMAIL_RULES.retentionDays * DAY_MS) }, status: { in: ['SENT', 'SKIPPED', 'FAILED'] } },
      });
      // Só marca no fim: se algo falhar, a próxima rodada tenta de novo.
      this.lastDay = day;
      return true;
    } finally {
      this.running = false;
    }
  }

  /** Alunos com conta ativa e e-mail confirmado, entre os informados. */
  private async eligible(ids: string[], extra: Prisma.UserWhereInput = {}) {
    if (!ids.length) return [];
    return this.prisma.user.findMany({
      where: { id: { in: ids }, status: UserStatus.ACTIVE, deletedAt: null, emailVerified: true, accountType: { in: STUDENTS }, ...extra },
      select: { id: true },
    });
  }

  /** Última atividade de estudo de cada pessoa desde `since`. */
  private async studiedSince(since: Date, until?: Date): Promise<Map<string, Date>> {
    const range = { gte: since, ...(until ? { lt: until } : {}) };
    const [logs, attempts, submissions, reviews] = await Promise.all([
      this.prisma.studyTimeLog.groupBy({ by: ['userId'], where: { startTime: range }, _max: { startTime: true } }),
      this.prisma.questionAttempt.groupBy({ by: ['userId'], where: { createdAt: range }, _max: { createdAt: true } }),
      this.prisma.simulationSubmission.groupBy({ by: ['userId'], where: { submittedAt: range }, _max: { submittedAt: true } }),
      this.prisma.flashcardReview.groupBy({ by: ['userId'], where: { reviewedAt: range }, _max: { reviewedAt: true } }),
    ]);
    const last = new Map<string, Date>();
    const add = (userId: string, at: Date | null) => {
      const current = last.get(userId);
      if (at && (!current || at > current)) last.set(userId, at);
    };
    for (const r of logs) add(r.userId, r._max.startTime);
    for (const r of attempts) add(r.userId, r._max.createdAt);
    for (const r of submissions) add(r.userId, r._max.submittedAt);
    for (const r of reviews) add(r.userId, r._max.reviewedAt);
    return last;
  }

  async weeklySummaries(now: Date) {
    const from = lastWeekStart(now);
    const studied = await this.studiedSince(from, new Date(from.getTime() + 7 * DAY_MS));
    const users = await this.eligible([...studied.keys()]);
    const weekStart = from.toISOString();
    return this.emails.enqueueMany(users.map(({ id }) => ({
      kind: 'weekly_summary' as const, userId: id, dedupeKey: `weekly:${id}:${weekStart.slice(0, 10)}`, refs: { weekStart },
    })));
  }

  /** Uma vez por pausa: a chave é a data da última atividade. */
  async reengagement(now: Date) {
    const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
    const last = await this.studiedSince(ago(INACTIVE_UNTIL_DAYS));
    const quiet = [...last].filter(([, at]) => at < ago(INACTIVE_AFTER_DAYS)).map(([id]) => id);
    // Quem entrou no app há pouco não está ausente, mesmo sem estudar.
    const users = await this.eligible(quiet, {
      OR: [{ lastLogin: null }, { lastLogin: { lt: ago(INACTIVE_AFTER_DAYS) } }],
      authSessions: { none: { lastUsedAt: { gte: ago(INACTIVE_AFTER_DAYS) } } },
    });
    return this.emails.enqueueMany(users.map(({ id }) => ({
      kind: 'reengagement' as const, userId: id, dedupeKey: `reengagement:${id}:${(last.get(id) as Date).toISOString().slice(0, 10)}`,
    })));
  }

  /** Só para quem estudou nos últimos 7 dias; quem parou recebe o de retorno. */
  async reviewReminders(now: Date) {
    const due = { nextReviewAt: { lte: brtDayEnd(now) } };
    const [topics, cards, active] = await Promise.all([
      this.prisma.topicMastery.groupBy({ by: ['userId'], where: due }),
      this.prisma.flashcard.groupBy({ by: ['userId'], where: due }),
      this.studiedSince(new Date(now.getTime() - 7 * DAY_MS)),
    ]);
    const pending = new Set([...topics, ...cards].map((row) => row.userId));
    const users = await this.eligible([...pending].filter((id) => active.has(id)));
    const period = Math.floor(brtDayStart(now).getTime() / (REVIEW_PERIOD_DAYS * DAY_MS));
    return this.emails.enqueueMany(users.map(({ id }) => ({ kind: 'review_reminder' as const, userId: id, dedupeKey: `review:${id}:${period}` })));
  }

  async subscriptions(now: Date) {
    const ends = (gte: Date, lte: Date) => ({ userId: { not: null }, status: { not: SubscriptionStatus.PENDING }, currentPeriodEnd: { gte, lte } });
    const select = { id: true, userId: true, currentPeriodEnd: true };
    const [expiring, expired] = await Promise.all([
      this.prisma.subscription.findMany({
        where: {
          ...ends(now, new Date(now.getTime() + EXPIRING_DAYS * DAY_MS)),
          // A mensal do Asaas e a assinatura do Mercado Pago renovam sozinhas.
          NOT: {
            billingCycle: BillingCycle.MONTHLY,
            status: { not: SubscriptionStatus.CANCELED },
            OR: [{ source: SubscriptionSource.ASAAS }, { source: SubscriptionSource.MERCADO_PAGO, providerSubscriptionId: { not: null } }],
          },
        },
        select,
      }),
      this.prisma.subscription.findMany({ where: ends(new Date(now.getTime() - 2 * DAY_MS), now), select }),
    ]);
    const toEmail = (kind: 'subscription_expiring' | 'subscription_expired') => (sub: (typeof expiring)[number]) => ({
      kind,
      userId: sub.userId as string,
      dedupeKey: `${kind}:${sub.id}:${(sub.currentPeriodEnd as Date).toISOString().slice(0, 10)}`,
      refs: { subscriptionId: sub.id },
    });
    return this.emails.enqueueMany([...expiring.map(toEmail('subscription_expiring')), ...expired.map(toEmail('subscription_expired'))]);
  }
}
