/**
 * Relatório de custo da IA a partir de ai_usage_events (docs/CUSTO_IA.md).
 * Função pura: recebe as somas por usuário, função e modelo e devolve os
 * totais, o custo por função e por modelo e a distribuição por aluno.
 */
import { AI_FEATURE_LABEL, AI_FEATURES, type AiFeature, type ModelPrice, costUsd, priceFor } from './ai-usage';

export interface UsageRow {
  userId: string | null;
  feature: string;
  provider: string;
  model: string;
  calls: number;
  emptyCalls: number;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  /** Chamadas que já gravaram o custo (preço e cotação do momento). */
  storedCalls?: number;
  /** Tokens só das chamadas sem custo gravado (as antigas); sem o campo, valem todos. */
  uncosted?: { inputTokens: number; outputTokens: number; cachedTokens: number };
  /** Soma do custo gravado nessas chamadas, em US$ e em R$. */
  storedCostUsd?: number;
  storedCostBrl?: number;
}

export interface UsageReport {
  days: number;
  usdToBrl: number;
  totals: { calls: number; emptyCalls: number; inputTokens: number; outputTokens: number; costUsd: number; costBrl: number };
  byFeature: { feature: string; label: string; calls: number; users: number; inputTokens: number; outputTokens: number; costUsd: number; costPerCallUsd: number }[];
  byModel: { provider: string; model: string; calls: number; inputTokens: number; outputTokens: number; costUsd: number; priced: boolean }[];
  students: {
    active: number;
    costUsd: number;
    averageUsd: number;
    medianUsd: number;
    p90Usd: number;
    maxUsd: number;
    /** Média por aluno ativo, projetada para 30 dias, em reais. */
    monthlyAverageBrl: number;
  };
  /** Chamadas sem aluno: equipe, tarefas da plataforma e resumos em cache. */
  otherCostUsd: number;
  unpricedModels: string[];
  /** Uso sem preço conhecido: fica fora dos totais, sem chutar um valor. */
  unknownCost: { calls: number; inputTokens: number; outputTokens: number };
}

const round = (value: number, digits = 6) => Number(value.toFixed(digits));

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

const labelOf = (feature: string) => (AI_FEATURES as readonly string[]).includes(feature) ? AI_FEATURE_LABEL[feature as AiFeature] : feature;

export function buildUsageReport(input: {
  rows: UsageRow[];
  /** Usuários que são alunos (os demais entram em "outros"). */
  studentIds: Set<string>;
  prices: Record<string, ModelPrice>;
  days: number;
  usdToBrl: number;
}): UsageReport {
  const { rows, studentIds, prices, days, usdToBrl } = input;
  const unpriced = new Set<string>();
  const features = new Map<string, UsageReport['byFeature'][number] & { userSet: Set<string> }>();
  const models = new Map<string, UsageReport['byModel'][number]>();
  const perStudent = new Map<string, number>();
  const totals = { calls: 0, emptyCalls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, costBrl: 0 };
  let otherCostUsd = 0;

  const unknownCost = { calls: 0, inputTokens: 0, outputTokens: 0 };
  let storedBrl = 0;
  let storedUsd = 0;

  for (const row of rows) {
    const price = priceFor(row.model, prices);
    // O custo gravado na chamada vale; as chamadas antigas (sem custo gravado)
    // são calculadas pela tabela de hoje. Sem preço nenhum: fica à parte.
    const rest = row.calls - Math.min(row.storedCalls ?? 0, row.calls);
    const restTokens = row.uncosted ?? row;
    const restCost = price && rest > 0 ? costUsd(restTokens, price) : 0;
    if (!price && rest > 0) {
      unpriced.add(row.model);
      unknownCost.calls += rest;
      unknownCost.inputTokens += restTokens.inputTokens;
      unknownCost.outputTokens += restTokens.outputTokens;
    }
    const cost = (row.storedCostUsd ?? 0) + restCost;
    storedUsd += row.storedCostUsd ?? 0;
    storedBrl += row.storedCostBrl ?? 0;

    totals.calls += row.calls;
    totals.emptyCalls += row.emptyCalls;
    totals.inputTokens += row.inputTokens;
    totals.outputTokens += row.outputTokens;
    totals.costUsd += cost;

    const f = features.get(row.feature) ?? { feature: row.feature, label: labelOf(row.feature), calls: 0, users: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, costPerCallUsd: 0, userSet: new Set<string>() };
    f.calls += row.calls;
    f.inputTokens += row.inputTokens;
    f.outputTokens += row.outputTokens;
    f.costUsd += cost;
    if (row.userId) f.userSet.add(row.userId);
    features.set(row.feature, f);

    const key = `${row.provider}|${row.model}`;
    const m = models.get(key) ?? { provider: row.provider, model: row.model, calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, priced: !!price };
    m.calls += row.calls;
    m.inputTokens += row.inputTokens;
    m.outputTokens += row.outputTokens;
    m.costUsd += cost;
    models.set(key, m);

    if (row.userId && studentIds.has(row.userId)) perStudent.set(row.userId, (perStudent.get(row.userId) ?? 0) + cost);
    else otherCostUsd += cost;
  }

  const costs = [...perStudent.values()].sort((a, b) => a - b);
  const studentCost = costs.reduce((sum, c) => sum + c, 0);
  const average = costs.length ? studentCost / costs.length : 0;
  const median = costs.length ? (costs.length % 2 ? costs[(costs.length - 1) / 2] : (costs[costs.length / 2 - 1] + costs[costs.length / 2]) / 2) : 0;

  // Em R$: o custo gravado usa a cotação de cada chamada; o resto, a de hoje.
  totals.costBrl = round(storedBrl + (totals.costUsd - storedUsd) * usdToBrl);
  totals.costUsd = round(totals.costUsd);

  return {
    days,
    usdToBrl,
    totals,
    byFeature: [...features.values()]
      .map(({ userSet, ...f }) => ({ ...f, users: userSet.size, costUsd: round(f.costUsd), costPerCallUsd: f.calls ? round(f.costUsd / f.calls) : 0 }))
      .sort((a, b) => b.costUsd - a.costUsd || b.calls - a.calls),
    byModel: [...models.values()].map((m) => ({ ...m, costUsd: round(m.costUsd) })).sort((a, b) => b.costUsd - a.costUsd || b.calls - a.calls),
    students: {
      active: costs.length,
      costUsd: round(studentCost),
      averageUsd: round(average),
      medianUsd: round(median),
      p90Usd: round(percentile(costs, 90)),
      maxUsd: round(costs[costs.length - 1] ?? 0),
      monthlyAverageBrl: round(days > 0 ? (average * usdToBrl * 30) / days : 0, 4),
    },
    otherCostUsd: round(otherCostUsd),
    unpricedModels: [...unpriced].sort(),
    unknownCost,
  };
}
