/**
 * Relatório de custo da IA a partir de ai_usage_events (docs/CUSTO_IA.md).
 * Função pura: recebe as somas por usuário, função, categoria, operação,
 * desfecho e modelo e devolve totais, custo por funcionalidade, por categoria
 * (aluno, administração, instituição), por modelo, por aluno e o histórico
 * diário.
 *
 * Operação = o pedido do usuário (uma mensagem, uma correção completa, uma
 * geração). Várias chamadas ao provedor (retries, fallbacks, falhas) da mesma
 * operação compartilham o operationId e contam como uma operação só. Linhas
 * antigas, sem operationId, valem uma operação por chamada.
 */
import {
  ADMIN_AI_FEATURES,
  AI_FEATURES,
  AI_FEATURE_LABEL,
  AI_USAGE_CATEGORIES,
  AI_USAGE_CATEGORY_LABEL,
  costUsd,
  normalizeUsageCategory,
  priceFor,
  type AiFeature,
  type AiUsageCategory,
  type ModelPrice,
} from './ai-usage';

export interface UsageRow {
  userId: string | null;
  feature: string;
  provider: string;
  model: string;
  /** Categoria gravada na chamada; vazio nas linhas antigas. */
  category?: string | null;
  /** Identificador da operação; vazio nas linhas antigas. */
  operationId?: string | null;
  /** OK | EMPTY | ERROR; vazio nas linhas antigas (valem OK). */
  status?: string | null;
  calls: number;
  emptyCalls: number;
  failedCalls?: number;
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

export interface UsageCategorySummary {
  category: AiUsageCategory;
  label: string;
  operations: number;
  calls: number;
  failedCalls: number;
  emptyCalls: number;
  users: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costBrl: number;
  costPerOperationUsd: number;
  costPerUserUsd: number;
}

export interface FeatureCategorySummary {
  category: AiUsageCategory;
  operations: number;
  calls: number;
  failedCalls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costBrl: number;
}

export interface FeatureUsage {
  feature: string;
  label: string;
  operations: number;
  calls: number;
  failedCalls: number;
  emptyCalls: number;
  users: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costBrl: number;
  costPerCallUsd: number;
  costPerOperationUsd: number;
  /** Divisão do custo entre alunos, instituições e administração. */
  byCategory: FeatureCategorySummary[];
}

export interface ModelUsage {
  provider: string;
  model: string;
  calls: number;
  failedCalls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costBrl: number;
  priced: boolean;
}

export interface UsageHistoryDay {
  /** Dia no fuso de São Paulo (YYYY-MM-DD). */
  date: string;
  operations: number;
  calls: number;
  failedCalls: number;
  emptyCalls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costBrl: number;
}

export interface UsageReport {
  days: number;
  usdToBrl: number;
  totals: {
    calls: number;
    failedCalls: number;
    emptyCalls: number;
    operations: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    costBrl: number;
    costPerCallUsd: number;
    costPerOperationUsd: number;
  };
  categories: UsageCategorySummary[];
  byFeature: FeatureUsage[];
  byModel: ModelUsage[];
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
  /** Custo fora dos alunos: instituições, equipe e administração. */
  otherCostUsd: number;
  unpricedModels: string[];
  /** Uso sem preço conhecido: fica fora dos totais, sem chutar um valor. */
  unknownCost: { operations: number; calls: number; inputTokens: number; outputTokens: number };
  history: UsageHistoryDay[];
}

export interface HistoryCostRow {
  date: string;
  model: string;
  storedCalls: number;
  storedCostUsd: number;
  storedCostBrl: number;
  uncosted: { inputTokens: number; outputTokens: number; cachedTokens: number };
}

export interface HistoryCountRow {
  date: string;
  calls: number;
  failedCalls: number;
  emptyCalls: number;
  /** operation_id distintos no dia (SQL count(DISTINCT)). */
  distinctOperations: number;
  /** Chamadas antigas sem operation_id no dia (cada uma vale uma operação). */
  legacyOperations: number;
  inputTokens: number;
  outputTokens: number;
}

const round = (value: number, digits = 6) => Number(value.toFixed(digits));
const safe = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

const labelOf = (feature: string) => ((AI_FEATURES as readonly string[]).includes(feature) ? AI_FEATURE_LABEL[feature as AiFeature] : feature);

/**
 * Categoria de uma linha: a gravada na chamada; nas linhas antigas, ADMIN nas
 * operações administrativas e tarefas sem usuário; senão o tipo de conta.
 */
export function resolveRowCategory(
  row: Pick<UsageRow, 'category' | 'feature' | 'userId'>,
  userCategories?: ReadonlyMap<string, AiUsageCategory | null>,
  studentIds?: ReadonlySet<string>,
): AiUsageCategory {
  const stored = normalizeUsageCategory(row.category);
  if (stored) return stored;
  if ((ADMIN_AI_FEATURES as readonly string[]).includes(row.feature)) return 'ADMIN';
  if (!row.userId) return 'ADMIN';
  const fromUser = userCategories?.get(row.userId);
  if (fromUser) return fromUser;
  if (studentIds?.has(row.userId)) return 'STUDENT';
  return 'ADMIN';
}

/** Acumulador de uma fatia (total, categoria, função ou função+categoria). */
class Acc {
  calls = 0;
  failedCalls = 0;
  emptyCalls = 0;
  inputTokens = 0;
  outputTokens = 0;
  costUsd = 0;
  storedUsd = 0;
  storedBrl = 0;
  legacyOps = 0;
  readonly opIds = new Set<string>();
  readonly users = new Set<string>();

  add(row: UsageRow, cost: number, storedUsd: number, storedBrl: number): void {
    this.calls += row.calls;
    this.failedCalls += row.failedCalls ?? (row.status === 'ERROR' ? row.calls : 0);
    this.emptyCalls += row.emptyCalls;
    this.inputTokens += row.inputTokens;
    this.outputTokens += row.outputTokens;
    this.costUsd += cost;
    this.storedUsd += storedUsd;
    this.storedBrl += storedBrl;
    if (row.operationId) this.opIds.add(row.operationId);
    else this.legacyOps += row.calls;
    if (row.userId) this.users.add(row.userId);
  }

  get operations(): number {
    return this.legacyOps + this.opIds.size;
  }

  brl(rate: number): number {
    return this.storedBrl + (this.costUsd - this.storedUsd) * rate;
  }
}

export function buildUsageReport(input: {
  rows: UsageRow[];
  /** Categoria por usuário derivada do tipo de conta (completa as linhas antigas). */
  userCategories?: ReadonlyMap<string, AiUsageCategory | null>;
  /** Compatibilidade: alunos reconhecidos só pelo id. */
  studentIds?: ReadonlySet<string>;
  prices: Record<string, ModelPrice>;
  days: number;
  usdToBrl: number;
  history?: UsageHistoryDay[];
}): UsageReport {
  const { rows, userCategories, studentIds, prices, days, usdToBrl } = input;
  const unpriced = new Set<string>();
  const total = new Acc();
  const categories = new Map<AiUsageCategory, Acc>(AI_USAGE_CATEGORIES.map((c) => [c, new Acc()]));
  const features = new Map<string, { acc: Acc; byCategory: Map<AiUsageCategory, Acc> }>();
  const models = new Map<string, { provider: string; model: string; acc: Acc; unpriced: boolean }>();
  const perStudent = new Map<string, number>();
  const unknown = { calls: 0, inputTokens: 0, outputTokens: 0, legacyOps: 0, opIds: new Set<string>() };

  for (const row of rows) {
    const price = priceFor(row.model, prices);
    // O custo gravado na chamada vale; as chamadas antigas (sem custo gravado)
    // são calculadas pela tabela de hoje. Sem preço nenhum: fica à parte.
    const storedCalls = Math.min(row.storedCalls ?? 0, row.calls);
    const rest = row.calls - storedCalls;
    const restTokens = row.uncosted ?? row;
    const storedUsd = safe(row.storedCostUsd);
    const storedBrl = safe(row.storedCostBrl);
    const restCost = price && rest > 0 ? costUsd(restTokens, price) : 0;
    if (!price && rest > 0) {
      unpriced.add(row.model);
      unknown.calls += rest;
      unknown.inputTokens += restTokens.inputTokens;
      unknown.outputTokens += restTokens.outputTokens;
      if (row.operationId) unknown.opIds.add(row.operationId);
      else unknown.legacyOps += rest;
    }
    const cost = storedUsd + restCost;

    const category = resolveRowCategory(row, userCategories, studentIds);
    total.add(row, cost, storedUsd, storedBrl);
    categories.get(category)!.add(row, cost, storedUsd, storedBrl);

    const f = features.get(row.feature) ?? { acc: new Acc(), byCategory: new Map<AiUsageCategory, Acc>() };
    f.acc.add(row, cost, storedUsd, storedBrl);
    const fc = f.byCategory.get(category) ?? new Acc();
    fc.add(row, cost, storedUsd, storedBrl);
    f.byCategory.set(category, fc);
    features.set(row.feature, f);

    const modelKey = `${row.provider}|${row.model}`;
    const m = models.get(modelKey) ?? { provider: row.provider, model: row.model, acc: new Acc(), unpriced: false };
    m.acc.add(row, cost, storedUsd, storedBrl);
    if (!price && rest > 0) m.unpriced = true;
    models.set(modelKey, m);

    if (category === 'STUDENT' && row.userId) {
      perStudent.set(row.userId, (perStudent.get(row.userId) ?? 0) + cost);
    }
  }

  const costs = [...perStudent.values()].sort((a, b) => a - b);
  const studentCost = costs.reduce((sum, c) => sum + c, 0);
  const average = costs.length ? studentCost / costs.length : 0;
  const median = costs.length ? (costs.length % 2 ? costs[(costs.length - 1) / 2] : (costs[costs.length / 2 - 1] + costs[costs.length / 2]) / 2) : 0;

  return {
    days,
    usdToBrl,
    totals: {
      calls: total.calls,
      failedCalls: total.failedCalls,
      emptyCalls: total.emptyCalls,
      operations: total.operations,
      inputTokens: total.inputTokens,
      outputTokens: total.outputTokens,
      costUsd: round(total.costUsd),
      costBrl: round(total.brl(usdToBrl)),
      costPerCallUsd: total.calls ? round(total.costUsd / total.calls) : 0,
      costPerOperationUsd: total.operations ? round(total.costUsd / total.operations) : 0,
    },
    categories: AI_USAGE_CATEGORIES.map((category) => {
      const acc = categories.get(category)!;
      return {
        category,
        label: AI_USAGE_CATEGORY_LABEL[category],
        operations: acc.operations,
        calls: acc.calls,
        failedCalls: acc.failedCalls,
        emptyCalls: acc.emptyCalls,
        users: acc.users.size,
        inputTokens: acc.inputTokens,
        outputTokens: acc.outputTokens,
        costUsd: round(acc.costUsd),
        costBrl: round(acc.brl(usdToBrl)),
        costPerOperationUsd: acc.operations ? round(acc.costUsd / acc.operations) : 0,
        costPerUserUsd: acc.users.size ? round(acc.costUsd / acc.users.size) : 0,
      };
    }),
    byFeature: [...features.entries()]
      .map(([feature, { acc, byCategory }]) => ({
        feature,
        label: labelOf(feature),
        operations: acc.operations,
        calls: acc.calls,
        failedCalls: acc.failedCalls,
        emptyCalls: acc.emptyCalls,
        users: acc.users.size,
        inputTokens: acc.inputTokens,
        outputTokens: acc.outputTokens,
        costUsd: round(acc.costUsd),
        costBrl: round(acc.brl(usdToBrl)),
        costPerCallUsd: acc.calls ? round(acc.costUsd / acc.calls) : 0,
        costPerOperationUsd: acc.operations ? round(acc.costUsd / acc.operations) : 0,
        byCategory: AI_USAGE_CATEGORIES.filter((category) => (byCategory.get(category)?.calls ?? 0) > 0).map((category) => {
          const ca = byCategory.get(category)!;
          return {
            category,
            operations: ca.operations,
            calls: ca.calls,
            failedCalls: ca.failedCalls,
            inputTokens: ca.inputTokens,
            outputTokens: ca.outputTokens,
            costUsd: round(ca.costUsd),
            costBrl: round(ca.brl(usdToBrl)),
          };
        }),
      }))
      .sort((a, b) => b.costUsd - a.costUsd || b.calls - a.calls || a.feature.localeCompare(b.feature)),
    byModel: [...models.values()]
      .map(({ provider, model, acc, unpriced: hasUnpriced }) => ({
        provider,
        model,
        calls: acc.calls,
        failedCalls: acc.failedCalls,
        inputTokens: acc.inputTokens,
        outputTokens: acc.outputTokens,
        costUsd: round(acc.costUsd),
        costBrl: round(acc.brl(usdToBrl)),
        priced: !hasUnpriced,
      }))
      .sort((a, b) => b.costUsd - a.costUsd || b.calls - a.calls || a.model.localeCompare(b.model)),
    students: {
      active: costs.length,
      costUsd: round(studentCost),
      averageUsd: round(average),
      medianUsd: round(median),
      p90Usd: round(percentile(costs, 90)),
      maxUsd: round(costs[costs.length - 1] ?? 0),
      monthlyAverageBrl: round(days > 0 ? (average * usdToBrl * 30) / days : 0, 4),
    },
    otherCostUsd: round(categories.get('ADMIN')!.costUsd + categories.get('INSTITUTIONAL')!.costUsd),
    unpricedModels: [...unpriced].sort(),
    unknownCost: {
      operations: unknown.legacyOps + unknown.opIds.size,
      calls: unknown.calls,
      inputTokens: unknown.inputTokens,
      outputTokens: unknown.outputTokens,
    },
    history: input.history ?? [],
  };
}

/**
 * Histórico diário: junta as contagens por dia (operações, chamadas, falhas,
 * tokens) com o custo por dia e modelo, calculando as chamadas antigas sem
 * custo gravado pela tabela de preços de hoje. Ordenado do dia mais recente
 * para o mais antigo.
 */
export function buildUsageHistory(input: {
  costs: HistoryCostRow[];
  counts: HistoryCountRow[];
  prices: Record<string, ModelPrice>;
  usdToBrl: number;
}): UsageHistoryDay[] {
  const money = new Map<string, { storedUsd: number; storedBrl: number; restUsd: number }>();
  for (const row of input.costs) {
    const price = priceFor(row.model, input.prices);
    const restUsd = price ? costUsd(row.uncosted, price) : 0;
    const acc = money.get(row.date) ?? { storedUsd: 0, storedBrl: 0, restUsd: 0 };
    acc.storedUsd += safe(row.storedCostUsd);
    acc.storedBrl += safe(row.storedCostBrl);
    acc.restUsd += restUsd;
    money.set(row.date, acc);
  }
  const days = new Map(input.counts.map((c) => [c.date, c]));
  for (const date of money.keys()) if (!days.has(date)) days.set(date, { date, calls: 0, failedCalls: 0, emptyCalls: 0, distinctOperations: 0, legacyOperations: 0, inputTokens: 0, outputTokens: 0 });

  return [...days.keys()]
    .sort()
    .reverse()
    .map((date) => {
      const c = days.get(date)!;
      const m = money.get(date) ?? { storedUsd: 0, storedBrl: 0, restUsd: 0 };
      return {
        date,
        operations: c.distinctOperations + c.legacyOperations,
        calls: c.calls,
        failedCalls: c.failedCalls,
        emptyCalls: c.emptyCalls,
        inputTokens: c.inputTokens,
        outputTokens: c.outputTokens,
        costUsd: round(m.storedUsd + m.restUsd),
        costBrl: round(m.storedBrl + m.restUsd * input.usdToBrl),
      };
    });
}
