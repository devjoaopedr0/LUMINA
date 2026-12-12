import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { parseModelPrices } from './ai-usage';
import { buildUsageReport, type UsageReport, type UsageRow } from './ai-usage-report';

const STUDENT_TYPES = ['STUDENT_INDEPENDENT', 'STUDENT_INSTITUTION'] as const;

@Injectable()
export class AiUsageReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Custo da IA nos últimos `days` dias, por função, por modelo e por aluno. */
  async report(days: number, now = new Date()): Promise<UsageReport> {
    const since = new Date(now.getTime() - days * 24 * 3600_000);
    const raw = await this.prisma.$queryRaw<
      { user_id: string | null; feature: string; provider: string; model: string; calls: bigint; empty_calls: bigint; input_tokens: bigint; output_tokens: bigint; cached_tokens: bigint }[]
    >(Prisma.sql`
      SELECT user_id, feature, provider, model,
             count(*) AS calls,
             count(*) FILTER (WHERE empty) AS empty_calls,
             coalesce(sum(input_tokens), 0) AS input_tokens,
             coalesce(sum(output_tokens), 0) AS output_tokens,
             coalesce(sum(cached_tokens), 0) AS cached_tokens
      FROM ai_usage_events
      WHERE created_at >= ${since}
      GROUP BY user_id, feature, provider, model`);
    const rows: UsageRow[] = raw.map((r) => ({
      userId: r.user_id,
      feature: r.feature,
      provider: r.provider,
      model: r.model,
      calls: Number(r.calls),
      emptyCalls: Number(r.empty_calls),
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
      cachedTokens: Number(r.cached_tokens),
    }));
    const userIds = [...new Set(rows.map((r) => r.userId).filter((id): id is string => !!id))];
    const students = userIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: userIds }, accountType: { in: [...STUDENT_TYPES] } }, select: { id: true } })
      : [];
    const usdToBrl = Number(this.config.get<string>('AI_USD_BRL')) || 5.5;
    return buildUsageReport({
      rows,
      studentIds: new Set(students.map((s) => s.id)),
      prices: parseModelPrices(this.config.get<string>('AI_MODEL_PRICES')),
      days,
      usdToBrl,
    });
  }
}
