import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ApiError, apiBetaMetrics, apiFeedbackList, apiSetFeedbackStatus } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  FEEDBACK_KIND_LABEL,
  FEEDBACK_STATUS_LABEL,
  hoursLabel,
  percent,
  type BetaMetrics,
  type FeedbackList,
  type FeedbackStatus,
} from '@/lib/beta';

const PERIODS = [14, 30, 90];
const STATUSES = Object.keys(FEEDBACK_STATUS_LABEL) as FeedbackStatus[];
const WEEK_LABEL: Record<string, string> = { w1: 'Semana 1', w2: 'Semana 2', w4: 'Semana 4' };

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="bg-white">
      <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {hint ? <p className="mt-1 text-xs text-graphite-500">{hint}</p> : null}
    </Card>
  );
}

function Metrics() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<BetaMetrics | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setData(null);
    setError('');
    apiBetaMetrics(getAccessToken() ?? '', days)
      .then((r) => alive && setData(r))
      .catch((e) => alive && setError(e instanceof ApiError ? e.message : 'Não foi possível carregar as métricas.'));
    return () => { alive = false; };
  }, [days]);

  return (
    <section aria-labelledby="metricas">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="metricas" className="text-lg font-semibold">Ativação e retenção</h2>
        <div className="flex gap-2" role="group" aria-label="Período de cadastro">
          {PERIODS.map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`rounded-full px-3 py-1 text-sm font-semibold ${days === d ? 'bg-primary text-white' : 'bg-white text-graphite-600 hover:bg-surface-line'}`}>
              {d} dias
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-sm text-graphite-500">Alunos cadastrados no período, sem as contas de teste. Ativação: respondeu questão, entregou simulado ou enviou redação até {data?.activation.withinDays ?? 7} dias depois do cadastro.</p>

      {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
      {!data && !error ? <p role="status" className="mt-4 flex items-center gap-2 text-sm text-graphite-500"><LoaderCircle className="h-4 w-4 animate-spin" />Carregando…</p> : null}

      {data ? (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Cadastros" value={data.signups.toLocaleString('pt-BR')} hint={`alunos nos últimos ${data.days} dias`} />
            <Stat label="Ativação" value={percent(data.activation.rate)} hint={`${data.activation.activated} de ${data.signups} usaram de verdade`} />
            <Stat label="Ativos em 7 dias" value={data.active.last7.toLocaleString('pt-BR')} hint="todos os alunos, não só os novos" />
            <Stat label="Ativos em 30 dias" value={data.active.last30.toLocaleString('pt-BR')} />
          </div>

          <h3 className="mt-6 text-base font-semibold">Primeira vez em cada parte</h3>
          <div className="mt-2 overflow-x-auto rounded-xl bg-white">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-graphite-500"><tr><th className="p-3">Passo</th><th className="p-3 text-right">Alunos</th><th className="p-3 text-right">dos cadastros</th><th className="p-3 text-right">Tempo até a 1ª vez (mediana)</th></tr></thead>
              <tbody>
                {data.funnel.map((f) => (
                  <tr key={f.step} className="border-t border-surface-line">
                    <td className="p-3 font-medium">{f.label}</td>
                    <td className="p-3 text-right">{f.users}</td>
                    <td className="p-3 text-right">{percent(f.rate)}</td>
                    <td className="p-3 text-right">{hoursLabel(f.medianHoursToFirst)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="mt-6 text-base font-semibold">Voltaram depois do cadastro</h3>
          <p className="text-xs text-graphite-500">Semana 1 = do 7º ao 13º dia. "—" quando a semana ainda não terminou para ninguém do grupo.</p>
          <div className="mt-2 overflow-x-auto rounded-xl bg-white">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-graphite-500"><tr><th className="p-3">Cadastro na semana de</th><th className="p-3 text-right">Alunos</th>{Object.keys(WEEK_LABEL).map((w) => <th key={w} className="p-3 text-right">{WEEK_LABEL[w]}</th>)}</tr></thead>
              <tbody>
                <tr className="border-t border-surface-line font-semibold">
                  <td className="p-3">Todos</td>
                  <td className="p-3 text-right">{data.signups}</td>
                  {Object.keys(WEEK_LABEL).map((w) => <td key={w} className="p-3 text-right">{percent(data.retention.overall[w])}</td>)}
                </tr>
                {data.retention.cohorts.map((c) => (
                  <tr key={c.weekStart} className="border-t border-surface-line">
                    <td className="p-3">{new Date(`${c.weekStart}T12:00:00`).toLocaleDateString('pt-BR')}</td>
                    <td className="p-3 text-right">{c.size}</td>
                    {Object.keys(WEEK_LABEL).map((w) => <td key={w} className="p-3 text-right">{percent(c.weeks[w])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 className="mt-6 text-base font-semibold">Marcos registrados pela tela</h3>
          <p className="text-xs text-graphite-500">Pessoas diferentes no período (inclui equipe e contas de teste).</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {data.events.map((e) => (
              <div key={e.name} className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-sm">
                <span>{e.label}</span>
                <span className="font-semibold">{e.users}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}

function Feedbacks() {
  const [status, setStatus] = useState<FeedbackStatus>('NEW');
  const [data, setData] = useState<FeedbackList | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setError('');
    apiFeedbackList(getAccessToken() ?? '', status)
      .then(setData)
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Não foi possível carregar os feedbacks.'));
  }, [status]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  async function move(id: string, next: FeedbackStatus) {
    setBusy(id);
    try {
      await apiSetFeedbackStatus(getAccessToken() ?? '', id, next);
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível atualizar.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="feedbacks" className="mt-10">
      <h2 id="feedbacks" className="text-lg font-semibold">Feedbacks</h2>
      <div className="mt-3 flex gap-2" role="group" aria-label="Situação">
        {STATUSES.map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={`rounded-full px-3 py-1 text-sm font-semibold ${status === s ? 'bg-graphite text-white' : 'bg-white text-graphite-600 hover:bg-surface-line'}`}>
            {FEEDBACK_STATUS_LABEL[s]}{data ? ` (${data.counts[s]})` : ''}
          </button>
        ))}
      </div>

      {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
      {!data && !error ? <p role="status" className="mt-4 flex items-center gap-2 text-sm text-graphite-500"><LoaderCircle className="h-4 w-4 animate-spin" />Carregando…</p> : null}
      {data && !data.items.length ? <Card className="mt-4 bg-white text-sm text-graphite-500">Nenhum feedback aqui.</Card> : null}

      <ul className="mt-4 space-y-3">
        {data?.items.map((f) => (
          <li key={f.id} className="rounded-xl bg-white p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-graphite-500">
              <span className="rounded-full bg-surface-card px-2 py-0.5 font-semibold text-graphite">{FEEDBACK_KIND_LABEL[f.kind]}</span>
              <span>{new Date(f.createdAt).toLocaleString('pt-BR')}</span>
              {f.page ? <span>em <code>{f.page}</code></span> : null}
              <span>· {f.author ? `${f.author.name ?? 'Sem nome'} (${f.author.email})` : 'conta excluída'}</span>
            </div>
            <p className="mt-2 whitespace-pre-wrap text-sm">{f.message}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {STATUSES.filter((s) => s !== f.status).map((s) => (
                <button key={s} type="button" disabled={busy === f.id} onClick={() => void move(f.id, s)} className="rounded-lg border border-surface-line px-2.5 py-1 text-xs font-semibold text-graphite-600 hover:bg-surface-card disabled:opacity-40">
                  {s === 'NEW' ? 'Voltar para novos' : s === 'READ' ? 'Marcar como lido' : 'Marcar como resolvido'}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** (Admin) Beta fechado: ativação, retenção, marcos de uso e feedbacks dos alunos. */
export function BetaAdmin() {
  return (
    <main className="min-h-screen bg-surface-card px-5 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-1 text-sm font-semibold text-graphite-500 hover:text-graphite"><ArrowLeft className="h-4 w-4" />Voltar ao painel</Link>
        <h1 className="mt-4 text-2xl font-bold">Beta: uso e feedback</h1>
        <p className="mt-1 text-sm text-graphite-500">Se os alunos estão usando, voltando e o que eles contam.</p>
        <div className="mt-6"><Metrics /></div>
        <Feedbacks />
      </div>
    </main>
  );
}
