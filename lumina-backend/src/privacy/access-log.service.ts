import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ACCESS_LOG_RETENTION_DAYS } from './account-data';

export type AccessEvent = 'login' | 'signup' | 'refresh' | 'google' | 'activity';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/**
 * Registros de acesso exigidos pelo Marco Civil da Internet (art. 15): quem
 * acessou, de qual IP, quando. Ficam 6 meses e não aparecem em nenhuma tela;
 * saem só por ordem judicial. Uma falha aqui nunca derruba a requisição.
 */
@Injectable()
export class AccessLogService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AccessLogService.name);
  /** Evita uma ida ao banco a cada requisição: o uso comum entra uma vez por hora. */
  private readonly seen = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  private warnedAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.VITEST) return;
    const purge = () => void this.purge().catch((error) => this.warn(error));
    setTimeout(purge, 60_000).unref?.();
    this.timer = setInterval(purge, DAY);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async record(userId: string, ip: string, event: AccessEvent, now = new Date()): Promise<void> {
    const bucket = event === 'activity' ? new Date(Math.floor(now.getTime() / HOUR) * HOUR) : now;
    const key = `${userId}|${ip}|${event}|${bucket.getTime()}`;
    if (event === 'activity' && this.seen.has(key)) return;
    try {
      await this.prisma.accessLog.createMany({
        data: [{ userId, ip: ip.slice(0, 45), event, bucket, createdAt: now }],
        skipDuplicates: true,
      });
      if (event === 'activity') this.remember(key, now.getTime());
    } catch (error) {
      this.warn(error);
    }
  }

  /** Apaga o que passou do prazo legal. */
  async purge(now = new Date()): Promise<number> {
    const { count } = await this.prisma.accessLog.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - ACCESS_LOG_RETENTION_DAYS * DAY) } },
    });
    return count;
  }

  private remember(key: string, at: number) {
    this.seen.set(key, at);
    if (this.seen.size <= 10_000) return;
    for (const [other, time] of this.seen) if (at - time >= HOUR) this.seen.delete(other);
  }

  private warn(error: unknown) {
    if (Date.now() - this.warnedAt < 10 * 60_000) return;
    this.warnedAt = Date.now();
    this.logger.warn(`Registro de acesso falhou (${(error as { code?: string }).code ?? (error as Error).name}). Confira as migrations.`);
  }
}
