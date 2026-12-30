import type { EnemItemStats } from '@/lib/api';
import { enemStatsMessage, percentLabel } from '@/lib/enem-item-stats';
import { positionLetter } from '@/lib/question-labels';

interface Props {
  stats: EnemItemStats;
  selectedPosition: number | null;
  correctPosition: number | null;
  isCorrect: boolean;
}

/** Como o Brasil respondeu esta questão no ENEM. Só aparece depois da resposta do aluno. */
export function EnemStatsCard({ stats, selectedPosition, correctPosition, isCorrect }: Props) {
  return (
    <section aria-label="Como foi no ENEM" className="mt-3 rounded-xl border border-surface-line bg-white p-3">
      <p className="text-xs font-semibold text-graphite">Como foi no ENEM {stats.year}</p>
      <p className="mt-1 text-sm leading-relaxed text-graphite-500">{enemStatsMessage(stats, selectedPosition, isCorrect)}</p>

      <ul className="mt-3 flex flex-col gap-1.5" aria-label="Quanto cada alternativa foi marcada">
        {stats.alternatives.map(({ position, percent }) => {
          const correct = position === correctPosition;
          const notes = [correct ? 'correta' : '', position === selectedPosition ? 'sua resposta' : ''].filter(Boolean).join(', ');
          return (
            <li key={position} className="flex items-center gap-2 text-xs text-graphite-500">
              <span className="w-4 font-semibold text-graphite">{positionLetter(position)}</span>
              <span className="h-2 flex-1 rounded bg-surface-card" aria-hidden>
                <span className={`block h-2 rounded ${correct ? 'bg-success' : 'bg-graphite-400'}`} style={{ width: `${percent}%` }} />
              </span>
              <span className="w-9 text-right font-semibold text-graphite">{percentLabel(percent)}</span>
              <span className="w-32">{notes}</span>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 text-xs font-semibold text-graphite">Quem acertou, por nota na área</p>
      <dl className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.bands.map((band) => (
          <div key={band.label} className="rounded-lg bg-surface-card px-2.5 py-1.5">
            <dt className="text-xs text-graphite-500">{band.label}</dt>
            <dd className="text-sm font-semibold text-graphite">{band.correctPercent === null ? 'poucos dados' : percentLabel(band.correctPercent)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-graphite-500">
        Microdados do Inep, {stats.participants.toLocaleString('pt-BR')} participantes. Respostas em branco ou com duas marcações completam os 100%.
      </p>
    </section>
  );
}
