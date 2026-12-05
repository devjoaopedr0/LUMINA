import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Flag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { getAccessToken } from '@/lib/auth';
import { apiArchiveGoal, apiCreateGoal, apiGoals } from '@/lib/api';
import { formatGoalAmount, goalPercent, goalPeriodLabel, goalStatus, GOAL_METRIC_INFO, type GoalMetric, type GoalPeriod, type PersonalGoal } from '@/lib/goals';
import { localDateKey } from '@/lib/utils';

const token = () => getAccessToken() ?? '';
const MAX_ACTIVE = 5;
const field = 'mt-1 w-full rounded-xl border border-surface-line bg-white p-2.5 text-sm';

export function GoalsPage() {
  const [goals, setGoals] = useState<PersonalGoal[] | null>(null);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [metric, setMetric] = useState<GoalMetric>('STUDY_DAYS');
  const [period, setPeriod] = useState<GoalPeriod>('WEEKLY');
  const [target, setTarget] = useState(String(GOAL_METRIC_INFO.STUDY_DAYS.suggestion));
  const today = localDateKey();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    let active = true;
    apiGoals(token())
      .then((rows) => { if (active) setGoals(rows); })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Não foi possível carregar suas metas.'); });
    return () => { active = false; };
  }, []);

  function chooseMetric(next: GoalMetric) {
    setMetric(next);
    setTarget(String(GOAL_METRIC_INFO[next].suggestion));
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    setFormError('');
    const amount = Number(target);
    if (!Number.isInteger(amount) || amount < 1) return setFormError('Informe um alvo inteiro maior que zero.');
    if (period === 'CUSTOM' && (!startDate || !endDate)) return setFormError('Escolha as datas de início e de fim.');
    setBusy(true);
    try {
      const goal = await apiCreateGoal(token(), { metric, target: amount, period, ...(period === 'CUSTOM' ? { startDate, endDate } : {}) });
      setGoals((list) => [...(list ?? []), goal]);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Não foi possível criar a meta.');
    } finally {
      setBusy(false);
    }
  }

  async function archive(goal: PersonalGoal) {
    setError('');
    try {
      await apiArchiveGoal(token(), goal.id);
      setGoals((list) => (list ?? []).filter((g) => g.id !== goal.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível encerrar a meta.');
    }
  }

  const full = (goals?.length ?? 0) >= MAX_ACTIVE;

  return (
    <main className="min-h-screen bg-surface-card px-5 pb-28 pt-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} />Voltar à visão geral</Link>
        <header className="my-8">
          <h1 className="text-3xl font-bold">Minhas metas</h1>
          <p className="mt-3 max-w-3xl text-graphite-500">
            Escolha o que quer alcançar e acompanhe sem precisar marcar nada: o progresso vem do que você já faz na Lumina.
            Metas possíveis funcionam melhor que metas enormes, e descanso também faz parte do estudo.
          </p>
        </header>

        {error ? <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p> : null}
        {!goals && !error ? <p role="status" className="text-sm text-graphite-500">Carregando…</p> : null}

        {goals ? (
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <section aria-label="Metas ativas" className="space-y-4">
              {goals.length === 0 ? (
                <Card className="bg-white">
                  <p className="text-sm text-graphite-500">Você ainda não tem metas. Comece com uma pequena, como estudar 5 dias nesta semana.</p>
                </Card>
              ) : null}
              {goals.map((goal) => {
                const percent = goalPercent(goal);
                return (
                  <Card key={goal.id} className="bg-white">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">{goalPeriodLabel(goal)}</p>
                        <h2 className="mt-1 text-lg font-semibold">
                          {GOAL_METRIC_INFO[goal.metric].label}: {formatGoalAmount(goal.metric, goal.target)}
                        </h2>
                      </div>
                      <button type="button" onClick={() => void archive(goal)} className="rounded-full p-2 text-graphite-500 hover:bg-graphite/5 hover:text-graphite" aria-label={`Encerrar a meta ${GOAL_METRIC_INFO[goal.metric].label}`} title="Encerrar meta">
                        <Trash2 size={18} />
                      </button>
                    </div>
                    <div className="mt-4 h-3 overflow-hidden rounded-full bg-surface-card" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Progresso da meta">
                      <div className={`h-full rounded-full ${goal.done ? 'bg-success' : 'bg-primary'}`} style={{ width: `${percent}%` }} />
                    </div>
                    <p className="mt-2 flex items-center gap-2 text-sm">
                      {goal.done ? <CheckCircle2 size={16} className="text-success" /> : null}
                      <span className="font-semibold">{formatGoalAmount(goal.metric, goal.progress)}</span>
                      <span className="text-graphite-500">de {formatGoalAmount(goal.metric, goal.target)} · {percent}%</span>
                    </p>
                    <p className="mt-1 text-sm text-graphite-500">{goalStatus(goal)}</p>
                  </Card>
                );
              })}
            </section>

            <Card className="h-fit bg-white">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Flag size={18} />Nova meta</h2>
              {full ? (
                <p className="mt-3 text-sm text-graphite-500">Você já tem {MAX_ACTIVE} metas. Encerre uma para criar outra.</p>
              ) : (
                <form onSubmit={(e) => void create(e)} className="mt-4 space-y-4">
                  <label className="block text-sm font-medium">O que medir
                    <select value={metric} onChange={(e) => chooseMetric(e.target.value as GoalMetric)} className={field}>
                      {(Object.keys(GOAL_METRIC_INFO) as GoalMetric[]).map((m) => <option key={m} value={m}>{GOAL_METRIC_INFO[m].label}</option>)}
                    </select>
                    <span className="mt-1 block text-xs font-normal text-graphite-500">{GOAL_METRIC_INFO[metric].hint}</span>
                  </label>
                  <label className="block text-sm font-medium">Alvo ({GOAL_METRIC_INFO[metric].unit})
                    <input type="number" min={1} step={1} required value={target} onChange={(e) => setTarget(e.target.value)} className={field} />
                  </label>
                  <fieldset>
                    <legend className="text-sm font-medium">Período</legend>
                    <div className="mt-1 flex gap-2">
                      {(['WEEKLY', 'CUSTOM'] as const).map((p) => (
                        <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}
                          className={`flex-1 rounded-xl border px-3 py-2 text-sm ${period === p ? 'border-graphite bg-graphite text-white' : 'border-surface-line bg-white'}`}>
                          {p === 'WEEKLY' ? 'Toda semana' : 'Datas próprias'}
                        </button>
                      ))}
                    </div>
                    {period === 'WEEKLY' ? <p className="mt-1 text-xs text-graphite-500">Recomeça toda segunda-feira.</p> : null}
                  </fieldset>
                  {period === 'CUSTOM' ? (
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block text-sm font-medium">Início<input type="date" required min={today} value={startDate} onChange={(e) => setStartDate(e.target.value)} className={field} /></label>
                      <label className="block text-sm font-medium">Fim<input type="date" required min={startDate || today} value={endDate} onChange={(e) => setEndDate(e.target.value)} className={field} /></label>
                      <p className="col-span-2 text-xs text-graphite-500">Até 31 dias.</p>
                    </div>
                  ) : null}
                  {formError ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{formError}</p> : null}
                  <Button type="submit" disabled={busy} className="w-full">{busy ? 'Criando…' : 'Criar meta'}</Button>
                </form>
              )}
            </Card>
          </div>
        ) : null}
      </div>
    </main>
  );
}
