import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { isServerless } from './serverless';
import { SlidingWindowLimiter } from '../mailer/sliding-window-limiter';

const CLEANUP_EVERY_MS = 6 * 60 * 60_000;

/** `count` inclui esta vez. `null` = o banco não respondeu (ou falta a migration). */
export type TakeResult = { allowed: boolean; count: number } | null;

/**
 * Contadores no banco, iguais para todas as instâncias. Um único comando soma
 * e confere o limite, então duas instâncias não passam juntas da última vaga.
 */
@Injectable()
export class SharedLimitsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SharedLimitsService.name);
  private readonly fallback = new Map<string, SlidingWindowLimiter>();
  private warnedAt = 0;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    // Na Vercel, quem limpa é o JobsService.
    if (process.env.VITEST || isServerless()) return;
    this.timer = setInterval(() => void this.cleanup().catch((error) => this.warn(error)), CLEANUP_EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Ocupa uma vaga da chave, se houver. A contagem zera depois de `windowMs`. */
  async take(key: string, max: number, windowMs: number): Promise<TakeResult> {
    if (max <= 0) return { allowed: false, count: 0 };
    try {
      const rows = await this.prisma.$queryRaw<Array<{ count: number }>>(Prisma.sql`
        INSERT INTO "shared_counters" AS c ("key", "count", "expires_at")
        VALUES (${key.slice(0, 200)}, 1, now() + ${windowMs}::double precision * interval '1 millisecond')
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN c."expires_at" <= now() THEN 1 ELSE c."count" + 1 END,
          "expires_at" = CASE WHEN c."expires_at" <= now() THEN EXCLUDED."expires_at" ELSE c."expires_at" END
        WHERE c."expires_at" <= now() OR c."count" < ${max}::int
        RETURNING "count"`);
      return rows.length ? { allowed: true, count: Number(rows[0].count) } : { allowed: false, count: max };
    } catch (error) {
      this.warn(error);
      return null;
    }
  }

  /** Limite por conta. Sem o banco, cai para um limite na memória desta instância. */
  async allow(name: string, id: string, max: number, windowMs: number): Promise<boolean> {
    const result = await this.take(`${name}:${id}`, max, windowMs);
    if (result) return result.allowed;
    let limiter = this.fallback.get(name);
    if (!limiter) this.fallback.set(name, (limiter = new SlidingWindowLimiter(max, windowMs)));
    return limiter.allow(id);
  }

  /** Apaga as contagens vencidas. */
  async cleanup(): Promise<void> {
    await this.prisma.$executeRaw(Prisma.sql`DELETE FROM "shared_counters" WHERE "expires_at" < now()`);
  }

  private warn(error: unknown) {
    if (Date.now() - this.warnedAt < 10 * 60_000) return;
    this.warnedAt = Date.now();
    this.logger.warn(`Contadores compartilhados indisponíveis (${(error as { code?: string }).code ?? (error as Error).name}). Confira as migrations.`);
  }
}
