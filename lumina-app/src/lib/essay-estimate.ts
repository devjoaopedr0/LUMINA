/**
 * Margem da nota total da LuminIA: em 60 redações com nota humana (Essay-BR),
 * 75% ficaram a até 160 pontos da nota da IA e o erro médio foi de 134.
 * Medição em docs/CORRECAO_REDACAO_SCANNER.md, "Margem de erro".
 */
export const ESSAY_SCORE_MARGIN = 160;

/** Faixa provável da nota total, dentro de 0 a 1000. */
export function essayScoreRange(total: number): { min: number; max: number } {
  return { min: Math.max(0, total - ESSAY_SCORE_MARGIN), max: Math.min(1000, total + ESSAY_SCORE_MARGIN) };
}
