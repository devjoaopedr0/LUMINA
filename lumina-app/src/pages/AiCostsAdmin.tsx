import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, LoaderCircle } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { ApiError, apiAiUsage } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { brl, dayLabel, toBrl, tokens, type AiUsageCategory, type AiUsageReport } from '@/lib/ai-costs';

const PERIODS = [7, 30, 90];
const CATEGORY_SHORT: Record<AiUsageCategory, string> = {
  STUDENT: 'Alunos',
  INSTITUTIONAL: 'Instituições',
  ADMIN: 'Administração',
};

const count = (value: number | undefined) => (value ?? 0).toLocaleString('pt-BR');

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="bg-white">
      <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {hint ? <p className="mt-1 text-xs text-graphite-500">{hint}</p> : null}
    </Card>
  );
}

function TableHead({ children }: { children: ReactNode }) {
  return <thead className="text-left text-xs text-graphite-500"><tr>{children}</tr></thead>;
}

/**
 * (Admin) Custo da IA medido: tokens de cada chamada, agrupados por operação,
 * categoria (alunos, instituições e equipe, administração), função e modelo.
 * Cada chamada grava o custo com o preço e a cotação do momento.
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

  const categories = report?.categories ?? [];
  const category = (id: AiUsageCategory) => categories.find((c) => c.category === id);
  const students = report ? category('STUDENT') : undefined;
  const institutional = report ? category('INSTITUTIONAL') : undefined;
  const admin = report ? category('ADMIN') : undefined;
  const totalOperations = report?.totals.operations ?? 0;
  const totalFailed = report?.totals.failedCalls ?? 0;
  const unknown = report?.unknownCost;
  const history = report?.history ?? [];

  return (
    <main className="min-h-screen bg-surface-card px-5 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-1 text-sm font-semibold text-graphite-500 hover:text-graphite"><ArrowLeft className="h-4 w-4" />Voltar ao painel</Link>
        <h1 className="mt-4 text-2xl font-bold">Custo da IA</h1>
        <p className="mt-1 text-sm text-graphite-500">
          Cada chamada ao provedor grava tokens, custo, categoria e operação. Uma operação é o pedido (uma mensagem, uma correção completa, uma geração); tentativas, repetições e falhas da mesma operação ficam juntas. Operações administrativas não descontam créditos de alunos.
        </p>

        <div className="mt-5 flex gap-2" role="group" aria-label="Período">
          {PERIODS.map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`rounded-full px-3 py-1 text-sm font-semibold ${days === d ? 'bg-primary text-white' : 'bg-white text-graphite-600 hover:bg-surface-line'}`}>
              {d} dias
            </button>
          ))}
        </div>

        {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
        {!report && !error ? <p role="status" className="mt-6 flex items-center gap-2 text-sm text-graphite-500"><LoaderCircle className="h-4 w-4 animate-spin" />Carregando.</p> : null}

        {report ? (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label="Total no período"
                value={brl(report.totals.costBrl)}
                hint={`${count(report.totals.calls)} chamadas · ${count(totalOperations)} operações${totalFailed ? ` · ${count(totalFailed)} falhas` : ''}`}
              />
              <Stat
                label="Custo médio por operação"
                value={brl(toBrl(report.totals.costPerOperationUsd ?? 0, report))}
                hint={`em ${count(totalOperations)} operação(ões) no período`}
              />
              <Stat
                label="Alunos"
                value={brl(students?.costBrl ?? 0)}
                hint={`${count(students?.operations)} op · média ${brl(toBrl(students?.costPerUserUsd ?? 0, report))} por aluno`}
              />
              <Stat
                label="Instituições e equipe"
                value={brl(institutional?.costBrl ?? 0)}
                hint={`${count(institutional?.operations)} op · ${count(institutional?.users)} usuário(s)`}
              />
              <Stat
                label="Administração"
                value={brl(admin?.costBrl ?? 0)}
                hint={`não desconta créditos de alunos · ${count(admin?.operations)} op`}
              />
              <Stat label="Por aluno, ao mês" value={brl(report.students.monthlyAverageBrl)} hint={`média de ${report.students.active} aluno(s) com uso, projetada para 30 dias`} />
              <Stat label="Mediana por aluno" value={brl(toBrl(report.students.medianUsd, report))} hint={`no período; 90% gastam até ${brl(toBrl(report.students.p90Usd, report))}`} />
              <Stat label="Fora dos alunos" value={brl(toBrl(report.otherCostUsd, report))} hint="instituições, equipe e administração" />
            </div>

            {report.unpricedModels.length || unknown?.calls ? (
              <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                Sem preço cadastrado: {report.unpricedModels.join(', ') || '—'}.
                {unknown?.calls
                  ? ` ${count(unknown.calls)} chamada(s) em ${count(unknown.operations)} operação(ões), ${tokens(unknown.inputTokens)} de entrada e ${tokens(unknown.outputTokens)} de saída, ficaram fora dos totais.`
                  : ' Esse uso fica fora dos totais.'}
                {' '}Acrescente o preço em AI_MODEL_PRICES; as próximas chamadas gravam o custo.
              </p>
            ) : null}

            {!report.totals.calls ? (
              <Card className="mt-6 bg-white text-sm text-graphite-500">Nenhuma chamada de IA registrada neste período.</Card>
            ) : (
              <>
                <h2 className="mt-8 text-lg font-semibold">Por categoria</h2>
                <div className="mt-2 overflow-x-auto rounded-xl bg-white">
                  <table className="w-full text-sm">
                    <TableHead>
                      <th className="p-3">Categoria</th>
                      <th className="p-3 text-right">Operações</th>
                      <th className="p-3 text-right">Chamadas</th>
                      <th className="p-3 text-right">Falhas</th>
                      <th className="p-3 text-right">Usuários</th>
                      <th className="p-3 text-right">Entrada</th>
                      <th className="p-3 text-right">Saída</th>
                      <th className="p-3 text-right">Por operação</th>
                      <th className="p-3 text-right">Por usuário</th>
                      <th className="p-3 text-right">Total</th>
                    </TableHead>
                    <tbody>
                      {categories.map((c) => (
                        <tr key={c.category} className="border-t border-surface-line">
                          <td className="p-3 font-medium">{c.label}</td>
                          <td className="p-3 text-right">{count(c.operations)}</td>
                          <td className="p-3 text-right">{count(c.calls)}</td>
                          <td className="p-3 text-right">{count(c.failedCalls)}</td>
                          <td className="p-3 text-right">{count(c.users)}</td>
                          <td className="p-3 text-right">{tokens(c.inputTokens)}</td>
                          <td className="p-3 text-right">{tokens(c.outputTokens)}</td>
                          <td className="p-3 text-right">{brl(toBrl(c.costPerOperationUsd, report))}</td>
                          <td className="p-3 text-right">{brl(toBrl(c.costPerUserUsd, report))}</td>
                          <td className="p-3 text-right font-semibold">{brl(c.costBrl)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <h2 className="mt-8 text-lg font-semibold">Por funcionalidade</h2>
                <div className="mt-2 overflow-x-auto rounded-xl bg-white">
                  <table className="w-full text-sm">
                    <TableHead>
                      <th className="p-3">Função</th>
                      <th className="p-3 text-right">Operações</th>
                      <th className="p-3 text-right">Chamadas</th>
                      <th className="p-3 text-right">Falhas</th>
                      <th className="p-3 text-right">Usuários</th>
                      <th className="p-3 text-right">Entrada</th>
                      <th className="p-3 text-right">Saída</th>
                      <th className="p-3 text-right">Por operação</th>
                      <th className="p-3 text-right">Total</th>
                    </TableHead>
                    <tbody>
                      {report.byFeature.map((f) => (
                        <tr key={f.feature} className="border-t border-surface-line">
                          <td className="p-3">
                            <span className="font-medium">{f.label}</span>
                            {f.byCategory?.length ? (
                              <div className="mt-0.5 text-xs text-graphite-500">
                                {f.byCategory.map((c) => `${CATEGORY_SHORT[c.category] ?? c.category}: ${brl(c.costBrl ?? toBrl(c.costUsd, report))} (${count(c.operations)} op)`).join(' · ')}
                              </div>
                            ) : null}
                          </td>
                          <td className="p-3 text-right">{count(f.operations)}</td>
                          <td className="p-3 text-right">{count(f.calls)}</td>
                          <td className="p-3 text-right">{count(f.failedCalls)}</td>
                          <td className="p-3 text-right">{count(f.users)}</td>
                          <td className="p-3 text-right">{tokens(f.inputTokens)}</td>
                          <td className="p-3 text-right">{tokens(f.outputTokens)}</td>
                          <td className="p-3 text-right">{brl(toBrl(f.costPerOperationUsd, report))}</td>
                          <td className="p-3 text-right font-semibold">{brl(f.costBrl ?? toBrl(f.costUsd, report))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <h2 className="mt-8 text-lg font-semibold">Por modelo</h2>
                <div className="mt-2 overflow-x-auto rounded-xl bg-white">
                  <table className="w-full text-sm">
                    <TableHead>
                      <th className="p-3">Modelo</th>
                      <th className="p-3 text-right">Chamadas</th>
                      <th className="p-3 text-right">Falhas</th>
                      <th className="p-3 text-right">Entrada</th>
                      <th className="p-3 text-right">Saída</th>
                      <th className="p-3 text-right">Total</th>
                    </TableHead>
                    <tbody>
                      {report.byModel.map((m) => (
                        <tr key={`${m.provider}|${m.model}`} className="border-t border-surface-line">
                          <td className="p-3"><span className="font-medium">{m.model}</span> <span className="text-xs text-graphite-500">{m.provider}{m.priced ? '' : ' · sem preço'}</span></td>
                          <td className="p-3 text-right">{count(m.calls)}</td>
                          <td className="p-3 text-right">{count(m.failedCalls)}</td>
                          <td className="p-3 text-right">{tokens(m.inputTokens)}</td>
                          <td className="p-3 text-right">{tokens(m.outputTokens)}</td>
                          <td className="p-3 text-right font-semibold">{brl(m.costBrl ?? toBrl(m.costUsd, report))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {history.length ? (
                  <>
                    <h2 className="mt-8 text-lg font-semibold">Histórico diário</h2>
                    <div className="mt-2 max-h-96 overflow-auto rounded-xl bg-white">
                      <table className="w-full text-sm">
                        <TableHead>
                          <th className="p-3">Dia</th>
                          <th className="p-3 text-right">Operações</th>
                          <th className="p-3 text-right">Chamadas</th>
                          <th className="p-3 text-right">Falhas</th>
                          <th className="p-3 text-right">Entrada</th>
                          <th className="p-3 text-right">Saída</th>
                          <th className="p-3 text-right">Total</th>
                        </TableHead>
                        <tbody>
                          {history.map((d) => (
                            <tr key={d.date} className="border-t border-surface-line">
                              <td className="p-3 font-medium">{dayLabel(d.date)}</td>
                              <td className="p-3 text-right">{count(d.operations)}</td>
                              <td className="p-3 text-right">{count(d.calls)}</td>
                              <td className="p-3 text-right">{count(d.failedCalls)}</td>
                              <td className="p-3 text-right">{tokens(d.inputTokens)}</td>
                              <td className="p-3 text-right">{tokens(d.outputTokens)}</td>
                              <td className="p-3 text-right font-semibold">{brl(d.costBrl ?? toBrl(d.costUsd, report))}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : null}

                {report.totals.emptyCalls ? <p className="mt-3 text-xs text-graphite-500">{count(report.totals.emptyCalls)} chamada(s) voltaram sem texto e foram cobradas mesmo assim.</p> : null}
                {totalFailed ? <p className="mt-1 text-xs text-graphite-500">{count(totalFailed)} tentativa(s) falharam sem tokens (custo zero); cada tentativa conta como falha e a operação continua a mesma.</p> : null}
              </>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
