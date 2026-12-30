/** Custo da IA (tela da administração): tipos e formatação. */
export type AiUsageCategory = 'STUDENT' | 'ADMIN' | 'INSTITUTIONAL';

export interface AiUsageCategorySummary {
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

export interface AiUsageFeatureCategory {
  category: AiUsageCategory;
  operations: number;
  calls: number;
  failedCalls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costBrl: number;
}

export interface AiUsageFeature {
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
  byCategory?: AiUsageFeatureCategory[];
}

export interface AiUsageModel {
  provider: string;
  model: string;
  calls: number;
  failedCalls?: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costBrl?: number;
  priced: boolean;
}

export interface AiUsageHistoryDay {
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

export interface AiUsageReport {
  days: number;
  usdToBrl: number;
  totals: {
    calls: number;
    failedCalls?: number;
    emptyCalls: number;
    operations?: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    costBrl: number;
    costPerCallUsd?: number;
    costPerOperationUsd?: number;
  };
  /** (Servidor antigo não manda.) */
  categories?: AiUsageCategorySummary[];
  byFeature: AiUsageFeature[];
  byModel: AiUsageModel[];
  students: { active: number; costUsd: number; averageUsd: number; medianUsd: number; p90Usd: number; maxUsd: number; monthlyAverageBrl: number };
  otherCostUsd: number;
  unpricedModels: string[];
  /** Uso sem preço conhecido: fora dos totais (servidor antigo não manda). */
  unknownCost?: { operations?: number; calls: number; inputTokens: number; outputTokens: number };
  /** Consumo por dia, do mais recente para o mais antigo (servidor antigo não manda). */
  history?: AiUsageHistoryDay[];
}

/** Reais com centavos; abaixo de 10 centavos mostra 4 casas (custo de uma chamada). */
export function brl(value: number): string {
  const digits = value !== 0 && Math.abs(value) < 0.1 ? 4 : 2;
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** 1.234 → "1,2 mil"; 2.500.000 → "2,5 mi". */
export function tokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (value >= 1_000) return `${(value / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return value.toLocaleString('pt-BR');
}

/** Custo em dólar convertido pela cotação do relatório. */
export const toBrl = (usd: number, report: Pick<AiUsageReport, 'usdToBrl'>) => usd * report.usdToBrl;

/** "2026-12-28" → "28/12". */
export function dayLabel(isoDate: string): string {
  const [, month, day] = isoDate.slice(0, 10).split('-');
  return day && month ? `${day}/${month}` : isoDate;
}
