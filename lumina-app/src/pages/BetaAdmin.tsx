import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ApiError, apiBetaMetrics } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { hoursLabel, percent, type BetaMetrics } from '@/lib/beta';

const PERIODS = [14, 30, 90];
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

/** (Admin) Beta fechado: ativação, retenção e marcos de uso. O feedback chega por e-mail. */
export function BetaAdmin() {
  return (
    <main className="min-h-screen bg-surface-card px-5 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-1 text-sm font-semibold text-graphite-500 hover:text-graphite"><ArrowLeft className="h-4 w-4" />Voltar ao painel</Link>
        <h1 className="mt-4 text-2xl font-bold">Beta: uso</h1>
        <p className="mt-1 text-sm text-graphite-500">Se os alunos estão usando e voltando. O feedback deles chega por e-mail.</p>
        <div className="mt-6"><Metrics /></div>
      </div>
    </main>
  );
}
