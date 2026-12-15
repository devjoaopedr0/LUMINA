import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ApiError, apiAiUsage } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { brl, toBrl, tokens, type AiUsageReport } from '@/lib/ai-costs';

const PERIODS = [7, 30, 90];

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="bg-white">
      <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {hint ? <p className="mt-1 text-xs text-graphite-500">{hint}</p> : null}
    </Card>
  );
}

/**
 * (Admin) Custo da IA medido: tokens de cada chamada, convertidos pela tabela
 * de preços do servidor (AI_MODEL_PRICES) e pela cotação AI_USD_BRL.
 */
export function AiCostsAdmin() {
  const [days, setDays] = useState(30);
  const [report, setReport] = useState<AiUsageReport | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setReport(null);
    setError('');
    apiAiUsage(getAccessToken() ?? '', days)
      .then((r) => alive && setReport(r))
      .catch((e) => alive && setError(e instanceof ApiError ? e.message : 'Não foi possível carregar o custo da IA.'));
    return () => { alive = false; };
  }, [days]);

  return (
    <main className="min-h-screen bg-surface-card px-5 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-1 text-sm font-semibold text-graphite-500 hover:text-graphite"><ArrowLeft className="h-4 w-4" />Voltar ao painel</Link>
        <h1 className="mt-4 text-2xl font-bold">Custo da IA</h1>
        <p className="mt-1 text-sm text-graphite-500">Cada chamada grava o custo com o preço e a cotação do momento. As chamadas antigas são calculadas pela tabela atual (AI_MODEL_PRICES e AI_USD_BRL).</p>

        <div className="mt-5 flex gap-2" role="group" aria-label="Período">
          {PERIODS.map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`rounded-full px-3 py-1 text-sm font-semibold ${days === d ? 'bg-primary text-white' : 'bg-white text-graphite-600 hover:bg-surface-line'}`}>
              {d} dias
            </button>
          ))}
        </div>

        {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
        {!report && !error ? <p role="status" className="mt-6 flex items-center gap-2 text-sm text-graphite-500"><LoaderCircle className="h-4 w-4 animate-spin" />Carregando…</p> : null}

        {report ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Por aluno, ao mês" value={brl(report.students.monthlyAverageBrl)} hint={`média de ${report.students.active} aluno(s) com uso, projetada para 30 dias`} />
              <Stat label="Mediana por aluno" value={brl(toBrl(report.students.medianUsd, report))} hint={`no período; 90% gastam até ${brl(toBrl(report.students.p90Usd, report))}`} />
              <Stat label="Total no período" value={brl(report.totals.costBrl)} hint={`${report.totals.calls.toLocaleString('pt-BR')} chamadas`} />
              <Stat label="Fora dos alunos" value={brl(toBrl(report.otherCostUsd, report))} hint="equipe, plataforma e resumos em cache" />
            </div>

            {report.unpricedModels.length ? (
              <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                Sem preço cadastrado: {report.unpricedModels.join(', ')}.
                {report.unknownCost?.calls ? ` ${report.unknownCost.calls.toLocaleString('pt-BR')} chamada(s), ${tokens(report.unknownCost.inputTokens)} de entrada e ${tokens(report.unknownCost.outputTokens)} de saída, ficaram fora dos totais.` : ' Esse uso fica fora dos totais.'}
                {' '}Acrescente o preço em AI_MODEL_PRICES; as próximas chamadas gravam o custo.
              </p>
            ) : null}

            {!report.totals.calls ? (
              <Card className="mt-6 bg-white text-sm text-graphite-500">Nenhuma chamada de IA registrada neste período.</Card>
            ) : (
              <>
                <h2 className="mt-8 text-lg font-semibold">Por função</h2>
                <div className="mt-2 overflow-x-auto rounded-xl bg-white">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-graphite-500"><tr><th className="p-3">Função</th><th className="p-3 text-right">Chamadas</th><th className="p-3 text-right">Usuários</th><th className="p-3 text-right">Entrada</th><th className="p-3 text-right">Saída</th><th className="p-3 text-right">Por chamada</th><th className="p-3 text-right">Total</th></tr></thead>
                    <tbody>
                      {report.byFeature.map((f) => (
                        <tr key={f.feature} className="border-t border-surface-line">
                          <td className="p-3 font-medium">{f.label}</td>
                          <td className="p-3 text-right">{f.calls.toLocaleString('pt-BR')}</td>
                          <td className="p-3 text-right">{f.users}</td>
                          <td className="p-3 text-right">{tokens(f.inputTokens)}</td>
                          <td className="p-3 text-right">{tokens(f.outputTokens)}</td>
                          <td className="p-3 text-right">{brl(toBrl(f.costPerCallUsd, report))}</td>
                          <td className="p-3 text-right font-semibold">{brl(toBrl(f.costUsd, report))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <h2 className="mt-8 text-lg font-semibold">Por modelo</h2>
                <div className="mt-2 overflow-x-auto rounded-xl bg-white">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-graphite-500"><tr><th className="p-3">Modelo</th><th className="p-3 text-right">Chamadas</th><th className="p-3 text-right">Entrada</th><th className="p-3 text-right">Saída</th><th className="p-3 text-right">Total</th></tr></thead>
                    <tbody>
                      {report.byModel.map((m) => (
                        <tr key={`${m.provider}|${m.model}`} className="border-t border-surface-line">
                          <td className="p-3"><span className="font-medium">{m.model}</span> <span className="text-xs text-graphite-500">{m.provider}{m.priced ? '' : ' · sem preço'}</span></td>
                          <td className="p-3 text-right">{m.calls.toLocaleString('pt-BR')}</td>
                          <td className="p-3 text-right">{tokens(m.inputTokens)}</td>
                          <td className="p-3 text-right">{tokens(m.outputTokens)}</td>
                          <td className="p-3 text-right font-semibold">{brl(toBrl(m.costUsd, report))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {report.totals.emptyCalls ? <p className="mt-3 text-xs text-graphite-500">{report.totals.emptyCalls} chamada(s) voltaram sem texto e foram cobradas mesmo assim.</p> : null}
              </>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
