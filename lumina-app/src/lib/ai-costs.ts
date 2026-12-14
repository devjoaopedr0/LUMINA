/** Custo da IA (tela da administração): tipos e formatação. */
export interface AiUsageReport {
  days: number;
  usdToBrl: number;
  totals: { calls: number; emptyCalls: number; inputTokens: number; outputTokens: number; costUsd: number; costBrl: number };
  byFeature: { feature: string; label: string; calls: number; users: number; inputTokens: number; outputTokens: number; costUsd: number; costPerCallUsd: number }[];
  byModel: { provider: string; model: string; calls: number; inputTokens: number; outputTokens: number; costUsd: number; priced: boolean }[];
  students: { active: number; costUsd: number; averageUsd: number; medianUsd: number; p90Usd: number; maxUsd: number; monthlyAverageBrl: number };
  otherCostUsd: number;
  unpricedModels: string[];
  /** Uso sem preço conhecido: fora dos totais (servidor antigo não manda). */
  unknownCost?: { calls: number; inputTokens: number; outputTokens: number };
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
