import { STUDY_TRACKS, type StudyTrack } from '@/lib/study-tracks';

/**
 * Escolha da trilha (cadastro, painel e perfil): um cartão por prova que a
 * Lumina atende, com o que ela tem de verdade, e "Outro" com o nome digitado.
 */
export function StudyTrackPicker({
  value,
  other,
  onChange,
  onOtherChange,
  idPrefix = 'trilha',
  compact = false,
}: {
  value: StudyTrack | null;
  other: string;
  onChange: (track: StudyTrack) => void;
  onOtherChange: (text: string) => void;
  idPrefix?: string;
  compact?: boolean;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-graphite">Qual vestibular você quer trilhar agora?</legend>
      <p className="mb-3 text-xs text-graphite-500">Dá para trocar depois, no perfil.</p>
      <div role="radiogroup" className={`grid gap-2 ${compact ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {STUDY_TRACKS.map((track) => {
          const checked = value === track.value;
          return (
            <label
              key={track.value}
              htmlFor={`${idPrefix}-${track.value}`}
              className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition ${checked ? 'border-primary bg-primary-50 ring-2 ring-primary/30' : 'border-surface-line bg-white hover:border-graphite-400'}`}
            >
              <input
                id={`${idPrefix}-${track.value}`}
                type="radio"
                name={`${idPrefix}-trilha`}
                value={track.value}
                checked={checked}
                onChange={() => onChange(track.value)}
                className="mt-1 accent-graphite"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-graphite">{track.label}</span>
                {!compact ? <span className="mt-0.5 block text-xs leading-relaxed text-graphite-500">{track.support}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
      {value === 'OUTRO' ? (
        <div className="mt-3">
          <label htmlFor={`${idPrefix}-outro`} className="mb-1.5 block text-sm font-medium text-graphite">
            Qual? <span className="font-normal text-graphite-400">(opcional)</span>
          </label>
          <input
            id={`${idPrefix}-outro`}
            value={other}
            maxLength={80}
            onChange={(event) => onOtherChange(event.target.value)}
            placeholder="Ex.: UFPR, ESA, Enem PPL, concurso da PM"
            className="w-full rounded-xl border border-surface-line bg-white p-3 text-sm"
          />
        </div>
      ) : null}
      {compact && value ? <p className="mt-2 text-xs leading-relaxed text-graphite-500">{STUDY_TRACKS.find((t) => t.value === value)?.support}</p> : null}
    </fieldset>
  );
}
