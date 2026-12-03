import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EmailMessage, EmailMessageStatus, Prisma, UserStatus } from '@prisma/client';
import { isServerless } from '../common/serverless';
import { PrismaService } from '../database/prisma.service';
import { brtHour } from '../notifications/notification-rules';
import { DEFAULT_PREFERENCES, EMAIL_RULES, EmailKind, EmailRefs, EmailSpec, emailSpec } from './email-catalog';
import { EmailContentService } from './email-content.service';
import { EmailProviderError } from './email-provider';
import { EmailService, isDeliverable } from './email.service';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const inSendingWindow = (now: Date) => brtHour(now) >= EMAIL_RULES.sendFromHour && brtHour(now) < EMAIL_RULES.sendUntilHour;

/**
 * Processa a fila de e-mails. Cada mensagem é reservada com uma atualização
 * condicional (PENDING → SENDING), então duas instâncias nunca pegam a mesma.
 * Preferências, limites e estado do aluno são conferidos aqui, na hora do
 * envio, e não quando a mensagem entrou na fila.
 */
@Injectable()
export class EmailOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailOutboxService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private pausedUntil = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailService,
    private readonly content: EmailContentService,
  ) {}

  onModuleInit() {
    if (process.env.VITEST || isServerless() || !this.emails.queueEnabled) return;
    const tick = () => this.run().catch((error) => this.logger.warn(`Fila de e-mails falhou: ${(error as { code?: string }).code ?? (error as Error).name}`));
    this.timer = setInterval(tick, EMAIL_RULES.pollSeconds * 1000);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Uma rodada. Devolve quantas mensagens foram processadas. */
  async run(now = new Date()): Promise<number> {
    if (this.running || !this.emails.queueEnabled || now.getTime() < this.pausedUntil) return 0;
    this.running = true;
    let processed = 0;
    try {
      await this.recoverStale(now);
      for (const message of await this.due(now)) {
        const claimed = await this.prisma.emailMessage.updateMany({
          where: { id: message.id, status: EmailMessageStatus.PENDING },
          data: { status: EmailMessageStatus.SENDING, lockedAt: new Date() },
        });
        if (!claimed.count) continue;
        processed += 1;
        // Problema de configuração vale para todas: para a rodada aqui.
        if (!(await this.process(message, now))) break;
      }
    } finally {
      this.running = false;
    }
    return processed;
  }

  /** Essenciais primeiro; os demais só no horário permitido. */
  private async due(now: Date): Promise<EmailMessage[]> {
    const where: Prisma.EmailMessageWhereInput = { status: EmailMessageStatus.PENDING, nextAttemptAt: { lte: now } };
    const orderBy = { nextAttemptAt: 'asc' } as const;
    const essential = await this.prisma.emailMessage.findMany({ where: { ...where, category: 'ESSENTIAL' }, orderBy, take: EMAIL_RULES.batchSize });
    const room = EMAIL_RULES.batchSize - essential.length;
    if (!room || !inSendingWindow(now)) return essential;
    const others = await this.prisma.emailMessage.findMany({ where: { ...where, category: { not: 'ESSENTIAL' } }, orderBy, take: room });
    return [...essential, ...others];
  }

  /**
   * Mensagem presa em SENDING: o servidor caiu no meio e não dá para saber se
   * ela saiu. Dentro do prazo da chave de repetição, tentar de novo é seguro.
   * Depois dele, só as essenciais voltam: melhor repetir um aviso de
   * segurança ou cobrança do que perdê-lo. As outras não arriscam repetir.
   */
  private async recoverStale(now: Date) {
    const ago = (minutes: number) => new Date(now.getTime() - minutes * MINUTE);
    const stale: Prisma.EmailMessageWhereInput = { status: EmailMessageStatus.SENDING, lockedAt: { lt: ago(EMAIL_RULES.staleLockMinutes) } };
    await this.prisma.emailMessage.updateMany({
      where: { ...stale, category: { not: 'ESSENTIAL' }, firstAttemptAt: { lt: ago(EMAIL_RULES.idempotencyMinutes) } },
      data: { status: EmailMessageStatus.FAILED, reason: 'unknown_delivery', lockedAt: null, refs: {} },
    });
    await this.prisma.emailMessage.updateMany({ where: stale, data: { status: EmailMessageStatus.PENDING, lockedAt: null } });
  }

  /** false = problema de configuração; a rodada deve parar. */
  private async process(message: EmailMessage, now: Date): Promise<boolean> {
    const finish = (status: EmailMessageStatus, reason: string | null, extra: Prisma.EmailMessageUpdateInput = {}) =>
      this.prisma.emailMessage.update({ where: { id: message.id }, data: { status, reason, lockedAt: null, refs: {}, ...extra } });

    const spec = emailSpec(message.kind);
    let sending = false;
    try {
      if (!spec) {
        await finish('FAILED', 'unknown_kind');
        return true;
      }
      const user = await this.prisma.user.findUnique({
        where: { id: message.userId },
        select: { id: true, email: true, emailVerified: true, status: true, deletedAt: true, lastLogin: true, profile: { select: { firstName: true } }, emailPreference: true },
      });
      if (!user || user.status !== UserStatus.ACTIVE || user.deletedAt) {
        await finish('SKIPPED', 'inactive_user');
        return true;
      }
      if (now.getTime() - message.createdAt.getTime() > spec.maxAgeHours * HOUR) {
        await finish(spec.category === 'ESSENTIAL' ? 'FAILED' : 'SKIPPED', 'too_old');
        return true;
      }
      if (!isDeliverable(user.email, this.emails.config.provider === 'preview' ? [] : this.emails.config.blockedDomains)) {
        await finish('SKIPPED', 'invalid_recipient');
        return true;
      }
      const blocked = await this.blockedBy(spec, user, now);
      if (blocked) {
        await finish('SKIPPED', blocked);
        return true;
      }
      const content = await this.content.build(
        message.kind as EmailKind,
        { id: user.id, firstName: user.profile?.firstName ?? null, lastLogin: user.lastLogin },
        (message.refs ?? {}) as EmailRefs,
        now,
      );
      if (!content) {
        await finish('SKIPPED', 'not_applicable');
        return true;
      }

      // Conta o prazo da chave de repetição a partir da primeira tentativa.
      if (!message.firstAttemptAt) await this.prisma.emailMessage.update({ where: { id: message.id }, data: { firstAttemptAt: now } });
      sending = true;
      const { messageId } = await this.emails.deliver({
        idempotencyKey: message.id,
        kind: message.kind,
        category: spec.category,
        sender: spec.sender,
        to: user.email,
        content,
        route: {
          provider: message.provider,
          save: async (provider) => {
            await this.prisma.emailMessage.update({ where: { id: message.id }, data: { provider } });
          },
        },
        ...(spec.preference ? { unsubscribe: { userId: user.id, key: spec.preference } } : {}),
      });
      sending = false;
      await finish('SENT', null, { sentAt: now, attempts: message.attempts + 1, providerMessageId: messageId?.slice(0, 200) ?? null });
      return true;
    } catch (error) {
      if (error instanceof EmailProviderError) return this.handleFailure(message, spec, error, now, finish);
      // Se o erro veio do banco depois do envio, a mensagem fica em SENDING e
      // volta por `recoverStale`, ainda protegida pela chave de repetição.
      this.logger.error(`E-mail ${message.id} (${message.kind}) parou ${sending ? 'no envio' : 'na preparação'}: ${(error as { code?: string }).code ?? (error as Error).name}`);
      return true;
    }
  }

  private async blockedBy(
    spec: EmailSpec,
    user: { id: string; emailVerified: boolean; emailPreference: Record<string, unknown> | null },
    now: Date,
  ): Promise<string | null> {
    if (!spec.preference) return null;
    if (!this.emails.featureEnabled(spec.preference)) return 'feature_disabled';
    // Sem confirmação, o endereço pode ser de outra pessoa.
    if (!user.emailVerified) return 'email_not_verified';
    if (!(user.emailPreference?.[spec.preference] ?? DEFAULT_PREFERENCES[spec.preference])) return 'unsubscribed';
    if (!spec.capped) return null;

    const recent = await this.prisma.emailMessage.findMany({
      where: { userId: user.id, status: EmailMessageStatus.SENT, category: { not: 'ESSENTIAL' }, sentAt: { gt: new Date(now.getTime() - 7 * 24 * HOUR) } },
      select: { kind: true, sentAt: true },
    });
    const capped = recent.filter((m) => emailSpec(m.kind)?.capped);
    const tooSoon = capped.some((m) => m.sentAt && now.getTime() - m.sentAt.getTime() < EMAIL_RULES.minHoursBetween * HOUR);
    return tooSoon || capped.length >= EMAIL_RULES.maxPerWeek ? 'frequency_limit' : null;
  }

  private async handleFailure(
    message: EmailMessage,
    spec: EmailSpec | null,
    error: EmailProviderError,
    now: Date,
    finish: (status: EmailMessageStatus, reason: string | null, extra?: Prisma.EmailMessageUpdateInput) => Promise<unknown>,
  ): Promise<boolean> {
    const reason = `${error.failure}:${error.code}`.slice(0, 80);
    const retryAt = (ms: number, attempts: number) =>
      this.prisma.emailMessage.update({
        where: { id: message.id },
        data: { status: EmailMessageStatus.PENDING, lockedAt: null, reason, attempts, nextAttemptAt: new Date(now.getTime() + ms) },
      });

    if (error.failure === 'configuration') {
      // Nada foi aceito. Espera sem gastar tentativas, até `maxAgeHours`.
      const wait = EMAIL_RULES.configurationDelayMinutes * MINUTE;
      this.pausedUntil = now.getTime() + wait;
      this.logger.error(`Envio de e-mails pausado por 1 h: confira a chave, o remetente e os créditos do provedor (${error.code}).`);
      await this.prisma.emailMessage.update({
        where: { id: message.id },
        data: { status: EmailMessageStatus.PENDING, lockedAt: null, reason, firstAttemptAt: message.firstAttemptAt, nextAttemptAt: new Date(now.getTime() + wait) },
      });
      return false;
    }

    if (error.failure === 'postponed') {
      // Cota do dia ou do mês. Espera sem gastar tentativas, até `maxAgeHours`,
      // e a rodada continua: os essenciais têm cota própria.
      await this.prisma.emailMessage.update({
        where: { id: message.id },
        data: {
          status: EmailMessageStatus.PENDING, lockedAt: null, reason, firstAttemptAt: message.firstAttemptAt,
          nextAttemptAt: new Date(now.getTime() + EMAIL_RULES.quotaDelayMinutes * MINUTE),
        },
      });
      return true;
    }

    const attempts = message.attempts + 1;
    const delay = EMAIL_RULES.retryDelaysMinutes[message.attempts];
    const first = message.firstAttemptAt ?? now;
    const wait = Math.max((delay ?? 0) * MINUTE, error.retryAfterMs ?? 0);
    // Sem resposta do provedor e fora do prazo da chave, repetir pode duplicar.
    const unsafe = error.failure === 'ambiguous' && spec?.category !== 'ESSENTIAL'
      && now.getTime() + wait - first.getTime() > EMAIL_RULES.idempotencyMinutes * MINUTE;
    if (error.failure === 'permanent' || delay === undefined || attempts > this.emails.config.maxRetries || unsafe) {
      this.logger.warn(`E-mail ${message.id} (${message.kind}) não enviado: ${reason}`);
      await finish('FAILED', reason, { attempts });
      return true;
    }
    await retryAt(wait, attempts);
    return true;
  }
}
