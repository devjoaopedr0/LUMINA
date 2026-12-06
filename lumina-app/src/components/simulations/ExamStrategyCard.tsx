import type { ExamStrategy } from '@/lib/api';
import { formatDuration } from '@/lib/question-timer';

/** Estratégia de prova (item 36): ritmo, ordem sugerida e onde se perdeu tempo. */
export function ExamStrategyCard({ strategy }: { strategy: ExamStrategy }) {
  const slowerThanTarget = strategy.secondsPerQuestion > strategy.targetSecondsPerQuestion * 1.15;
  const best = strategy.order[0]?.correctPerHour ?? 0;
  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Estratégia de prova</p>
      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-graphite">
        <span>
          Ritmo: <strong>{formatDuration(strategy.secondsPerQuestion)}</strong> por questão
          <span className={slowerThanTarget ? ' text-red-700' : ' text-graphite-500'}> (ideal: {formatDuration(strategy.targetSecondsPerQuestion)})</span>
        </span>
        {strategy.slowMisses.positions.length > 0 && (
          <span>Tempo em erros demorados: <strong>{formatDuration(strategy.slowMisses.seconds)}</strong></span>
        )}
        {strategy.halves.first !== null && strategy.halves.second !== null && (
          <span>Acerto: {strategy.halves.first}% na 1ª metade, {strategy.halves.second}% na 2ª</span>
        )}
      </div>

      {strategy.tips.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-graphite">
          {strategy.tips.map((tip) => <li key={tip}>{tip}</li>)}
        </ul>
      )}

      {strategy.order.length > 1 && (
        <div className="mt-3">
          <p className="text-xs font-semibold text-graphite-500">Ordem sugerida (mais acertos por minuto primeiro)</p>
          <ol className="mt-1 space-y-1 text-sm">
            {strategy.order.map((row, index) => (
              <li key={row.name} className="flex items-center gap-2">
                <span className="w-5 text-right text-graphite-500">{index + 1}.</span>
                <span className="w-44 truncate" title={row.name}>{row.name}</span>
                <span className="h-2 flex-1 rounded bg-amber-100" aria-hidden>
                  <span className="block h-2 rounded bg-amber-500" style={{ width: `${best ? Math.max(4, (100 * row.correctPerHour) / best) : 0}%` }} />
                </span>
                <span className="w-56 text-right text-xs text-graphite-500">
                  {row.correct}/{row.questions} · {formatDuration(row.secondsPerQuestion)} por questão
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <p className="mt-3 text-xs text-graphite-500">
        O tempo de cada questão é medido enquanto o enunciado está na tela, com a aba aberta. É uma estimativa para comparar, não um cronômetro.
      </p>
    </div>
  );
}
