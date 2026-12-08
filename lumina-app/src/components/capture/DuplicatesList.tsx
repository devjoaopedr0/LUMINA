import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Flag, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { apiReportQuestion } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import type { DuplicateView } from '@/lib/capture';

/**
 * Questões parecidas já existentes. Nada é juntado sozinho: o aluno vê,
 * decide e, se a existente tiver erro, sugere a correção nela.
 */
export function DuplicatesList({ items }: { items: DuplicateView[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Record<string, string>>({});

  async function suggest(id: string) {
    setBusy(true);
    try {
      await apiReportQuestion(getAccessToken() ?? '', id, 'CORRECTION', text.trim());
      setSent((s) => ({ ...s, [id]: 'Sugestão enviada à equipe do banco. Obrigado!' }));
      setOpen(null);
      setText('');
    } catch (e) {
      setSent((s) => ({ ...s, [id]: e instanceof Error ? e.message : 'Não foi possível enviar.' }));
    } finally {
      setBusy(false);
    }
  }

  if (!items.length) return <p className="text-sm text-graphite-500">Não encontramos questão parecida no banco.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((d, i) => (
        <li key={d.id ?? `hidden-${i}`} className="rounded-xl border border-surface-line bg-white p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded-full px-2 py-0.5 font-semibold ${d.level === 'PROBABLE' ? 'bg-alert/10 text-alert' : 'bg-graphite/5 text-graphite-600'}`}>
              <Copy className="mr-1 inline h-3 w-3" />
              {d.level === 'PROBABLE' ? 'Provavelmente a mesma' : 'Parecida'} · {Math.round(d.score * 100)}%
            </span>
            {[d.board, d.year, d.number ? `questão ${d.number}` : null].filter(Boolean).length ? (
              <span className="text-graphite-500">{[d.board, d.year, d.number ? `questão ${d.number}` : null].filter(Boolean).join(' · ')}</span>
            ) : null}
            <span className="text-graphite-400">{d.reasons.join(', ')}</span>
          </div>
          {d.visible && d.excerpt ? <p className="mt-2 text-graphite-700">{d.excerpt}</p> : <p className="mt-2 text-graphite-500">Uma questão parecida já está em análise pela equipe do banco.</p>}
          {d.visible && d.id ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <Link to={`/app/questoes?questionId=${encodeURIComponent(d.id)}`} className="text-xs font-semibold text-primary-700 underline">Ver no banco</Link>
              <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-graphite-600 underline" onClick={() => setOpen(open === d.id ? null : d.id)}>
                <Flag className="h-3 w-3" />Sugerir correção
              </button>
            </div>
          ) : null}
          {open && open === d.id ? (
            <div className="mt-2">
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1000} className="w-full rounded-xl border border-surface-line px-3 py-2 text-sm" placeholder="O que está diferente ou errado na questão do banco?" />
              <Button size="sm" className="mt-1" disabled={busy || text.trim().length < 5} onClick={() => void suggest(d.id!)}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Enviar sugestão
              </Button>
            </div>
          ) : null}
          {d.id && sent[d.id] ? <p role="status" className="mt-1 text-xs text-graphite-600">{sent[d.id]}</p> : null}
        </li>
      ))}
    </ul>
  );
}
