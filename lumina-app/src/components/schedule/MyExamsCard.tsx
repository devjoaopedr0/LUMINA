import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { apiAddExam, apiExamCatalog, apiMyExams, apiRemoveExam } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { catalogOptions, countdownLabel, formatExamDays, isOngoing, STATUS_LABEL, type CatalogExam, type StudentExam } from '@/lib/exam-calendar';
import { localDateKey } from '@/lib/utils';

const token = () => getAccessToken() ?? '';
const message = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

const STATUS_STYLE: Record<StudentExam['status'], string> = {
  CONFIRMADA: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  PREVISTA: 'bg-amber-50 text-amber-800 border-amber-200',
  PROPRIA: 'bg-surface-card text-graphite-500 border-surface-line',
};

function StatusBadge({ status }: { status: StudentExam['status'] }) {
  return <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

/**
 * Minhas provas: o aluno marca vestibulares do catálogo (data confirmada pela
 * banca ou prevista) ou uma prova própria. Avisa a página quando a lista muda,
 * para a revisão de véspera seguir a prova mais próxima.
 */
export function MyExamsCard({ onChange }: { onChange?: (exams: StudentExam[]) => void }) {
  const [exams, setExams] = useState<StudentExam[] | null>(null);
  const [catalog, setCatalog] = useState<CatalogExam[]>([]);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<'catalog' | 'own'>('catalog');
  const [catalogKey, setCatalogKey] = useState('');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const today = localDateKey();

  function update(list: StudentExam[]) {
    setExams(list);
    onChange?.(list);
  }

  useEffect(() => {
    let active = true;
    Promise.all([apiMyExams(token()), apiExamCatalog(token())])
      .then(([mine, options]) => { if (!active) return; setCatalog(options); setExams(mine); onChange?.(mine); })
      .catch((e) => { if (active) { setError(message(e, 'Não foi possível carregar suas provas.')); setExams([]); } });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const options = catalogOptions(catalog, exams ?? []);
  const selected = options.find((o) => o.key === catalogKey) ?? null;

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiAddExam(token(), mode === 'catalog' ? { catalogKey } : { title, date });
      update(await apiMyExams(token()));
      setAdding(false);
      setCatalogKey('');
      setTitle('');
      setDate('');
    } catch (e) {
      setError(message(e, 'Não foi possível marcar a prova.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setError('');
    try {
      await apiRemoveExam(token(), id);
      update((exams ?? []).filter((e) => e.id !== id));
    } catch (e) {
      setError(message(e, 'Não foi possível tirar a prova.'));
    }
  }

  return (
    <Card className="mb-6 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarDays size={18} className="text-primary-600" />Minhas provas</h2>
        {!adding ? (
          <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1 rounded-xl border border-surface-line px-3 py-1.5 text-sm font-semibold">
            <Plus size={15} />Marcar prova
          </button>
        ) : null}
      </div>

      {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
      {!exams ? <p role="status" className="mt-3 text-sm text-graphite-500">Carregando suas provas…</p> : null}
      {exams && !exams.length && !adding ? (
        <p className="mt-3 text-sm text-graphite-500">Marque o ENEM, um vestibular ou uma prova da escola. A revisão de véspera passa a seguir a prova mais próxima.</p>
      ) : null}

      {exams?.length ? (
        <ul className="mt-4 divide-y divide-surface-line">
          {exams.map((exam) => (
            <li key={exam.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="font-semibold">{exam.title}</p>
                <p className="mt-0.5 text-sm text-graphite-500">{formatExamDays(exam)}{exam.description ? ` · ${exam.description}` : ''}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <StatusBadge status={exam.status} />
                  {exam.source ? <a href={exam.source} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 underline">Fonte oficial<ExternalLink size={12} /></a> : null}
                  {exam.status === 'PREVISTA' ? <span className="text-xs text-graphite-400">A data muda sozinha quando a banca confirmar.</span> : null}
                  {exam.dateChanged ? <span className="text-xs font-semibold text-amber-700">A data mudou desde que você marcou.</span> : null}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-graphite px-3 py-1 text-sm font-bold text-white">{countdownLabel(exam.daysLeft, isOngoing(exam, today))}</span>
                <button type="button" onClick={() => remove(exam.id)} aria-label={`Tirar ${exam.title}`} className="text-graphite-400 hover:text-red-700"><Trash2 size={16} /></button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {adding ? (
        <form onSubmit={add} className="mt-4 space-y-3 rounded-2xl border border-surface-line p-4">
          <div className="flex gap-2" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'catalog'} onClick={() => setMode('catalog')}
              className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${mode === 'catalog' ? 'bg-graphite text-white' : 'border border-surface-line'}`}>Vestibulares</button>
            <button type="button" role="tab" aria-selected={mode === 'own'} onClick={() => setMode('own')}
              className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${mode === 'own' ? 'bg-graphite text-white' : 'border border-surface-line'}`}>Outra prova</button>
          </div>

          {mode === 'catalog' ? (
            <>
              <label className="block text-sm font-semibold">
                Prova
                <select required value={catalogKey} onChange={(e) => setCatalogKey(e.target.value)} className="mt-1 block w-full rounded-xl border border-surface-line bg-white px-3 py-2 font-normal">
                  <option value="">Escolha…</option>
                  {options.map((o) => (
                    <option key={o.key} value={o.key}>{o.title} · {formatExamDays(o)} ({o.status === 'CONFIRMADA' ? 'confirmada' : 'prevista'})</option>
                  ))}
                </select>
              </label>
              {selected ? (
                <p className="flex flex-wrap items-center gap-2 text-sm text-graphite-500">
                  <StatusBadge status={selected.status} />
                  {selected.description}
                  {selected.status === 'PREVISTA' ? ' · Prevista pelo calendário dos anos anteriores.' : null}
                </p>
              ) : null}
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
              <label className="block text-sm font-semibold">
                Nome da prova
                <input required minLength={2} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: prova de Química do colégio"
                  className="mt-1 block w-full rounded-xl border border-surface-line px-3 py-2 font-normal" />
              </label>
              <label className="block text-sm font-semibold">
                Data
                <input required type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)}
                  className="mt-1 block w-full rounded-xl border border-surface-line px-3 py-2 font-normal" />
              </label>
            </div>
          )}

          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="rounded-xl bg-graphite px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? 'Marcando…' : 'Marcar'}</button>
            <button type="button" onClick={() => { setAdding(false); setError(''); }} className="rounded-xl border border-surface-line px-4 py-2 text-sm font-semibold">Cancelar</button>
          </div>
        </form>
      ) : null}
    </Card>
  );
}
