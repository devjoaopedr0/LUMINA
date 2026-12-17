import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface MultiSelectOption {
  value: string;
  label: string;
}

/**
 * Lista suspensa em que se marca mais de uma opção (filtros do banco). O botão
 * mostra o nome do campo, a opção escolhida ou "N escolhidas".
 */
export function MultiSelect({
  label,
  options,
  value,
  onChange,
  disabled = false,
  disabledLabel,
  className = '',
}: {
  label: string;
  options: MultiSelectOption[];
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  disabledLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const chosen = options.filter((o) => value.includes(o.value));
  const summary = disabled && disabledLabel ? disabledLabel : chosen.length === 0 ? label : chosen.length === 1 ? chosen[0].label : `${label}: ${chosen.length} escolhidas`;

  function toggle(option: string) {
    const next = value.includes(option) ? value.filter((v) => v !== option) : [...value, option];
    onChange(options.map((o) => o.value).filter((v) => next.includes(v)));
  }

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={chosen.length ? `${label}: ${chosen.map((o) => o.label).join(', ')}` : label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border border-surface-line bg-white p-3 text-left text-sm disabled:cursor-not-allowed disabled:opacity-60 ${chosen.length ? 'font-medium text-graphite' : 'text-graphite-500'}`}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <div id={listId} role="listbox" aria-multiselectable="true" aria-label={label} className="absolute z-30 mt-1 max-h-72 w-full min-w-[12rem] overflow-auto rounded-xl border border-surface-line bg-white p-1 shadow-lg">
          {options.length === 0 ? <p className="p-2 text-sm text-graphite-500">Nada para escolher.</p> : null}
          {options.map((option) => {
            const selected = value.includes(option.value);
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => toggle(option.value)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-graphite/5 ${selected ? 'font-semibold text-graphite' : 'text-graphite-600'}`}
              >
                <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${selected ? 'border-graphite bg-graphite text-white' : 'border-graphite-300'}`}>
                  {selected ? <Check className="h-3 w-3" /> : null}
                </span>
                {option.label}
              </button>
            );
          })}
          {value.length ? (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded-lg px-2 py-1.5 text-left text-xs font-semibold text-graphite-500 hover:bg-graphite/5">
              Limpar {label.toLowerCase()}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
