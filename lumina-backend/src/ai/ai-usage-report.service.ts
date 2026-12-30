import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { categoryForAccountType, parseModelPrices, usdToBrlRate, type AiUsageCategory } from './ai-usage';
import {
  buildUsageHistory,
  buildUsageReport,
  type HistoryCostRow,
  type HistoryCountRow,
  type UsageReport,
  type UsageRow,
} from './ai-usage-report';

/** Dia civil de São Paulo (o relatório é lido pela administração no Brasil). */
const DAY_SQL = `to_char(created_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')`;

@Injectable()
export class AiUsageReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Custo da IA nos últimos `days` dias: por categoria (aluno, administração,
   * instituição), função, modelo, aluno e dia.
   */
  async report(days: number, now = new Date()): Promise<UsageReport> {
    const since = new Date(now.getTime() - days * 24 * 3600_000);
    const usdToBrl = usdToBrlRate(this.config.get<string>('AI_USD_BRL'));
    const prices = parseModelPrices(this.config.get<string>('AI_MODEL_PRICES'));

    const raw = await this.prisma.$queryRaw<
      {
        user_id: string | null;
        feature: string;
        category: string | null;
        operation_id: string | null;
        status: string | null;
        provider: string;
        model: string;
        calls: bigint;
        empty_calls: bigint;
        failed_calls: bigint;
        input_tokens: bigint;
        output_tokens: bigint;
        cached_tokens: bigint;
        stored_calls: bigint;
        stored_cost_usd: number | null;
        stored_cost_brl: number | null;
        uncosted_input: bigint;
        uncosted_output: bigint;
        uncosted_cached: bigint;
      }[]
    >(Prisma.sql`
      SELECT user_id, feature, category, operation_id, status, provider, model,
             count(*) AS calls,
             count(*) FILTER (WHERE empty) AS empty_calls,
             count(*) FILTER (WHERE status = 'ERROR') AS failed_calls,
             coalesce(sum(input_tokens), 0) AS input_tokens,
             coalesce(sum(output_tokens), 0) AS output_tokens,
             coalesce(sum(cached_tokens), 0) AS cached_tokens,
             count(cost_usd) AS stored_calls,
             sum(cost_usd) AS stored_cost_usd,
             sum(cost_usd * coalesce(usd_to_brl, ${usdToBrl}::float8)) AS stored_cost_brl,
             coalesce(sum(input_tokens) FILTER (WHERE cost_usd IS NULL), 0) AS uncosted_input,
             coalesce(sum(output_tokens) FILTER (WHERE cost_usd IS NULL), 0) AS uncosted_output,
             coalesce(sum(cached_tokens) FILTER (WHERE cost_usd IS NULL), 0) AS uncosted_cached
      FROM ai_usage_events
      WHERE created_at >= ${since}
      GROUP BY user_id, feature, category, operation_id, status, provider, model`);

    const rows: UsageRow[] = raw.map((r) => ({
      userId: r.user_id,
      feature: r.feature,
      provider: r.provider,
      model: r.model,
      category: r.category,
      operationId: r.operation_id,
      status: r.status,
      calls: Number(r.calls),
      emptyCalls: Number(r.empty_calls),
      failedCalls: Number(r.failed_calls),
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
      cachedTokens: Number(r.cached_tokens),
      storedCalls: Number(r.stored_calls),
      storedCostUsd: Number(r.stored_cost_usd ?? 0),
      storedCostBrl: Number(r.stored_cost_brl ?? 0),
      uncosted: { inputTokens: Number(r.uncosted_input), outputTokens: Number(r.uncosted_output), cachedTokens: Number(r.uncosted_cached) },
    }));

    // Tipo de conta de quem aparece nas linhas: completa a categoria das linhas antigas.
    const userIds = [...new Set(rows.map((r) => r.userId).filter((id): id is string => !!id))];
    const users = userIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, accountType: true } })
      : [];
    const userCategories = new Map<string, AiUsageCategory | null>(
      users.map((u) => [u.id, categoryForAccountType(u.accountType)]),
    );

    // Histórico diário: contagens por dia e custo por dia/modelo.
    const dayCountsRaw = await this.prisma.$queryRaw<
      {
        day: string;
        calls: bigint;
        empty_calls: bigint;
        failed_calls: bigint;
        distinct_operations: bigint;
        legacy_operations: bigint;
        input_tokens: bigint;
        output_tokens: bigint;
      }[]
    >(Prisma.sql`
      SELECT ${Prisma.raw(DAY_SQL)} AS day,
             count(*) AS calls,
             count(*) FILTER (WHERE empty) AS empty_calls,
             count(*) FILTER (WHERE status = 'ERROR') AS failed_calls,
             count(DISTINCT operation_id) AS distinct_operations,
             count(*) FILTER (WHERE operation_id IS NULL) AS legacy_operations,
             coalesce(sum(input_tokens), 0) AS input_tokens,
             coalesce(sum(output_tokens), 0) AS output_tokens
      FROM ai_usage_events
      WHERE created_at >= ${since}
      GROUP BY 1
      ORDER BY 1`);

    const dayCostsRaw = await this.prisma.$queryRaw<
      {
        day: string;
        model: string;
        stored_calls: bigint;
        stored_cost_usd: number | null;
        stored_cost_brl: number | null;
        uncosted_input: bigint;
        uncosted_output: bigint;
        uncosted_cached: bigint;
      }[]
    >(Prisma.sql`
      SELECT ${Prisma.raw(DAY_SQL)} AS day, model,
             count(cost_usd) AS stored_calls,
             sum(cost_usd) AS stored_cost_usd,
             sum(cost_usd * coalesce(usd_to_brl, ${usdToBrl}::float8)) AS stored_cost_brl,
             coalesce(sum(input_tokens) FILTER (WHERE cost_usd IS NULL), 0) AS uncosted_input,
             coalesce(sum(output_tokens) FILTER (WHERE cost_usd IS NULL), 0) AS uncosted_output,
             coalesce(sum(cached_tokens) FILTER (WHERE cost_usd IS NULL), 0) AS uncosted_cached
      FROM ai_usage_events
      WHERE created_at >= ${since}
      GROUP BY 1, model`);

    const counts: HistoryCountRow[] = dayCountsRaw.map((r) => ({
      date: String(r.day).slice(0, 10),
      calls: Number(r.calls),
      failedCalls: Number(r.failed_calls),
      emptyCalls: Number(r.empty_calls),
      distinctOperations: Number(r.distinct_operations),
      legacyOperations: Number(r.legacy_operations),
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
    }));
    const costs: HistoryCostRow[] = dayCostsRaw.map((r) => ({
      date: String(r.day).slice(0, 10),
      model: r.model,
      storedCalls: Number(r.stored_calls),
      storedCostUsd: Number(r.stored_cost_usd ?? 0),
      storedCostBrl: Number(r.stored_cost_brl ?? 0),
      uncosted: { inputTokens: Number(r.uncosted_input), outputTokens: Number(r.uncosted_output), cachedTokens: Number(r.uncosted_cached) },
    }));

    return buildUsageReport({
      rows,
      userCategories,
      prices,
      days,
      usdToBrl,
      history: buildUsageHistory({ costs, counts, prices, usdToBrl }),
    });
  }
}
