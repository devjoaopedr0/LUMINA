import type { EnemItemStats } from './api';

export const percentLabel = (value: number): string => `${Math.round(value)}%`;
const letter = (position: number) => String.fromCharCode(64 + position);

/** Uma frase que diz ao aluno o que o resultado dele significa perto do dos outros. */
export function enemStatsMessage(stats: EnemItemStats, selectedPosition: number | null, isCorrect: boolean): string {
  const right = percentLabel(stats.correctPercent);
  if (isCorrect) {
    return stats.correctPercent < 35
      ? `Só ${right} acertaram esta questão, e você está entre eles.`
      : `${right} dos participantes acertaram, como você.`;
  }
  // O erro mais comum às vezes supera até a certa: vale avisar que é uma pegadinha.
  if (selectedPosition === stats.topWrong.position) {
    return `Você marcou a ${letter(selectedPosition)}, o erro mais comum: ${percentLabel(stats.topWrong.percent)} fizeram o mesmo. Vale descobrir o que faz essa alternativa parecer certa.`;
  }
  if (stats.correctPercent >= 60) return `${right} dos participantes acertaram: é uma questão que vale garantir.`;
  return `${right} dos participantes acertaram. O erro mais comum foi a ${letter(stats.topWrong.position)}, com ${percentLabel(stats.topWrong.percent)}.`;
}
