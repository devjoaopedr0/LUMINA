import { useExamCoverage } from '@/hooks/useExamCoverage';
import { STUDY_TRACKS, studyTrackSupport, type StudyTrack } from '@/lib/study-tracks';

/**
 * Escolha das trilhas (cadastro, painel e perfil): um cartão por prova que a
 * Lumina atende, com o que ela tem de verdade, e "Outro" com o nome digitado.
 * Dá para marcar mais de uma.
 */
export function StudyTrackPicker({
  value,
  other,
  onChange,
  onOtherChange,
  idPrefix = 'trilha',
  compact = false,
}: {
  value: StudyTrack[];
  other: string;
  onChange: (tracks: StudyTrack[]) => void;
  onOtherChange: (text: string) => void;
  idPrefix?: string;
  compact?: boolean;
}) {
  const { coverage } = useExamCoverage();
  function toggle(track: StudyTrack) {
    const next = value.includes(track) ? value.filter((t) => t !== track) : [...value, track];
    onChange(STUDY_TRACKS.map((t) => t.value).filter((t) => next.includes(t)));
  }
  const chosen = STUDY_TRACKS.filter((t) => value.includes(t.value));
  return (
    <fieldset>
      <legend className="mb-1.5 block text-sm font-medium text-graphite">Quais vestibulares você quer trilhar agora?</legend>
      <p className="mb-3 text-xs text-graphite-500">Marque um ou mais. Dá para trocar depois, no perfil.</p>
      <div className={`grid gap-2 ${compact ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {STUDY_TRACKS.map((track) => {
          const checked = value.includes(track.value);
          return (
            <label
              key={track.value}
              htmlFor={`${idPrefix}-${track.value}`}
              className={`flex cursor-pointer gap-3 rounded-xl border p-3 transition ${checked ? 'border-primary bg-primary-50 ring-2 ring-primary/30' : 'border-surface-line bg-white hover:border-graphite-400'}`}
            >
              <input
                id={`${idPrefix}-${track.value}`}
                type="checkbox"
                value={track.value}
                checked={checked}
                onChange={() => toggle(track.value)}
                className="mt-1 h-4 w-4 shrink-0 accent-graphite"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-graphite">{track.label}</span>
                {!compact ? <span className="mt-0.5 block text-xs leading-relaxed text-graphite-500">{studyTrackSupport(track, coverage)}</span> : null}
              </span>
            </label>
          );
        })}
      </div>
      {value.includes('OUTRO') ? (
        <div className="mt-3">
          <label htmlFor={`${idPrefix}-outro`} className="mb-1.5 block text-sm font-medium text-graphite">
            Qual outro? <span className="font-normal text-graphite-400">(opcional)</span>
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
      {compact && chosen.length ? (
        <ul className="mt-2 space-y-1 text-xs leading-relaxed text-graphite-500">
          {chosen.map((t) => <li key={t.value}><span className="font-semibold text-graphite">{t.label}:</span> {studyTrackSupport(t, coverage)}</li>)}
        </ul>
      ) : null}
    </fieldset>
  );
}
