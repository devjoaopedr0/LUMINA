import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Circle, Clock3, FileText, Lock, PlayCircle, Route } from 'lucide-react';
import { QuestionResolution } from '@/components/QuestionResolution';
import { VideoLessonsModal } from '@/components/VideoLessonsModal';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  ApiError,
  apiCancelLevelingPlan,
  apiCreateLevelingPlan,
  apiCreateLevelingTrack,
  apiGetLevelingPlan,
  apiGetQuestion,
  apiLevelingDiagnosis,
  apiLevelingFundamentalsDone,
  apiMyLevelingPlans,
  type Question,
} from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  LEVEL_LABEL,
  PLAN_STATUS_LABEL,
  SEVERITY_LABEL,
  STEP_STATE_LABEL,
  currentStep,
  foundationsHint,
  masteryDelta,
  outcomeText,
  planProgress,
  poolSummary,
  stepTitle,
  type LevelingDiagnosis,
  type LevelingPlan,
  type LevelingStep,
} from '@/lib/leveling';
import { openMaterial } from '@/lib/open-material';

import { QuestionStem } from "@/components/question/QuestionStem";
const dateBr = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

function StepIcon({ step }: { step: LevelingStep }) {
  if (step.state === 'DONE') return <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />;
  if (step.state === 'LOCKED') return <Lock className="h-5 w-5 text-graphite-300" aria-hidden />;
  if (step.state === 'WAITING') return <Clock3 className="h-5 w-5 text-amber-600" aria-hidden />;
  if (step.kind === 'VIDEO') return <PlayCircle className="h-5 w-5 text-primary-700" aria-hidden />;
  return <Circle className="h-5 w-5 text-primary-700" aria-hidden />;
}

/** Questões da etapa atual, respondidas sem sair do nivelamento. */
function StepQuestions({ step, onAnswered }: { step: LevelingStep; onAnswered: () => void }) {
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [error, setError] = useState('');
  // Recarrega só quando o conjunto de questões muda: atualizar o progresso a
  // cada resposta não pode apagar o gabarito que o aluno acabou de ver.
  const idsKey = step.questionIds.join(',');
  useEffect(() => {
    let alive = true;
    setQuestions(null);
    Promise.all(idsKey.split(',').filter(Boolean).map((id) => apiGetQuestion(getAccessToken() ?? '', id)))
      .then((q) => alive && setQuestions(q))
      .catch(() => alive && setError('Não foi possível carregar as questões desta etapa.'));
    return () => {
      alive = false;
    };
  }, [idsKey]);

  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!questions) return <p role="status" className="text-sm text-graphite-500">Carregando questões…</p>;
  return (
    <ol className="space-y-5">
      {questions.map((q, i) => (
        <li key={q.id} className="rounded-2xl border border-surface-line bg-white p-4">
          <p className="text-xs font-semibold text-graphite-400">
            Questão {i + 1} de {questions.length} · {q.subject} · {q.topic}
            {step.results[q.id] === true ? ' · certa' : step.results[q.id] === false ? ' · errada (pode refazer)' : ''}
          </p>
          <QuestionStem className="mt-2" questionId={q.id} stem={q.stem} assets={q.assets} alternatives={q.alternatives} />
          <QuestionResolution questionId={q.id} alternatives={q.alternatives} explanation={q.explanation} type={q.type} format={q.format} onAnswered={onAnswered} allowSimilarQuestion={false} />
        </li>
      ))}
    </ol>
  );
}

function PlanDetail({ plan, onChange }: { plan: LevelingPlan; onChange: (p: LevelingPlan) => void }) {
  const [video, setVideo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const step = currentStep(plan);
  // A etapa que o aluno está vendo só muda quando ele pede: ao bater a meta,
  // o gabarito da última resposta continua na tela.
  const [viewKind, setViewKind] = useState<string | null>(step?.kind ?? null);
  const viewing = plan.steps.find((s) => s.kind === viewKind && s.questionIds.length > 0) ?? step;
  const finishedViewing = viewing && viewing.state === 'DONE' && viewing.kind !== step?.kind;
  const delta = masteryDelta(plan);
  const pool = poolSummary(plan.poolInfo);
  const refresh = useCallback(() => {
    apiGetLevelingPlan(getAccessToken() ?? '', plan.id).then(onChange).catch(() => undefined);
  }, [plan.id, onChange]);

  async function act(fn: () => Promise<LevelingPlan>) {
    setBusy(true);
    setError('');
    try {
      onChange(await fn());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível concluir a ação.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card className="bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-primary-700">{plan.subjectName}</p>
            <h2 className="text-2xl font-bold">{plan.topicName}</h2>
            <p className="mt-1 text-sm text-graphite-500">
              {PLAN_STATUS_LABEL[plan.status]} · {planProgress(plan)}% · criado em {dateBr(plan.createdAt)}
              {plan.createdBySelf ? '' : ' pelo seu professor'}
              {plan.level ? ` · ${LEVEL_LABEL[plan.level]}` : ''}
              {plan.trackPosition ? ` · ${plan.trackPosition}º da trilha` : ''}
            </p>
          </div>
          {plan.status === 'ACTIVE' ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => apiCancelLevelingPlan(getAccessToken() ?? '', plan.id))}>Cancelar nivelamento</Button>
          ) : null}
        </div>
        <div className="mt-3 h-2 rounded-full bg-surface-card" aria-hidden>
          <div className="h-2 rounded-full bg-primary" style={{ width: `${planProgress(plan)}%` }} />
        </div>
        {pool ? <p className="mt-3 text-xs text-graphite-500">{pool}</p> : null}
        {plan.status === 'COMPLETED' ? (
          <div className={`mt-3 rounded-xl p-3 text-sm ${plan.outcome === 'KEEP_DEVELOPING' ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-900'}`}>
            <p>{outcomeText(plan)}</p>
            {plan.outcome === 'KEEP_DEVELOPING' ? (
              <Button size="sm" className="mt-2" disabled={busy} onClick={() => void act(() => apiCreateLevelingPlan(getAccessToken() ?? '', { topicId: plan.topicId }))}>Começar um novo ciclo</Button>
            ) : null}
          </div>
        ) : null}
        {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
      </Card>

      <ol className="space-y-2" aria-label="Etapas do nivelamento">
        {plan.steps.map((s) => (
          <li key={s.kind} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${step?.kind === s.kind ? 'border-primary bg-primary/5' : 'border-surface-line bg-white'}`}>
            <StepIcon step={s} />
            <div className="flex-1">
              <p className="font-semibold">{stepTitle(s, plan.topicName)} <span className="font-normal text-graphite-400">· {STEP_STATE_LABEL[s.state]}</span></p>
              {s.questionIds.length ? (
                <p className="text-graphite-500">{s.correct} de {s.questionIds.length} certas · meta {s.target}</p>
              ) : null}
              {s.kind === 'REVIEW' && s.state === 'WAITING' ? <p className="text-graphite-500">Libera em {dateBr(plan.reviewAt)}: retomar depois de alguns dias consolida o que você desenvolveu.</p> : null}
              {s.kind === 'REASSESS' && s.state === 'DONE' && delta !== null ? <p className="text-graphite-500">Domínio {plan.baselineMastery} → {plan.currentMastery}</p> : null}
              {s.note ? <p className="text-xs text-amber-800">{s.note}</p> : null}
              {s.kind === 'VIDEO' && plan.status === 'ACTIVE' ? (
                <>
                  <p className="text-graphite-500">Comece pelo conteúdo: entender a ideia antes de praticar faz as questões renderem mais.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setVideo(true)}><PlayCircle className="h-4 w-4" />Videoaulas</Button>
                    {plan.materials.map((m) => (
                      <Button key={m.id} size="sm" variant="outline" onClick={() => void openMaterial(m)} title={m.sameTopic ? 'Material da sua turma sobre este assunto' : 'Material da sua turma sobre a matéria'}>
                        <FileText className="h-4 w-4" />{m.title}
                      </Button>
                    ))}
                    {s.state !== 'DONE' ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(() => apiLevelingFundamentalsDone(getAccessToken() ?? '', plan.id))}>Já estudei o conteúdo</Button> : null}
                  </div>
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ol>

      {viewing && (plan.status === 'ACTIVE' || finishedViewing) ? (
        <section aria-label={stepTitle(viewing, plan.topicName)}>
          <h3 className="mb-3 text-lg font-bold">{stepTitle(viewing, plan.topicName)}</h3>
          {finishedViewing ? (
            <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
              <span>Etapa concluída: {viewing.correct} de {viewing.questionIds.length} certas.</span>
              {step ? <Button size="sm" onClick={() => setViewKind(step.kind)}>Ir para: {stepTitle(step, plan.topicName)}</Button> : null}
            </div>
          ) : null}
          <StepQuestions key={viewing.kind} step={viewing} onAnswered={refresh} />
        </section>
      ) : null}
      {video ? <VideoLessonsModal topicId={plan.topicId} topic={plan.topicName} onClose={() => setVideo(false)} /> : null}
    </div>
  );
}

/** Diagnóstico: lacunas por matéria, na ordem da trilha, com o que fazer em cada uma. */
function DiagnosisPanel({ diagnosis, onCreated }: { diagnosis: LevelingDiagnosis; onCreated: (plans: LevelingPlan[], message: string) => void }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const full = diagnosis.activeCount >= diagnosis.maxActive;

  async function run(key: string, fn: () => Promise<{ plans: LevelingPlan[]; message: string }>) {
    setBusy(key);
    setError('');
    try {
      const { plans, message } = await fn();
      onCreated(plans, message);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível montar o nivelamento.');
    } finally {
      setBusy('');
    }
  }

  if (!diagnosis.subjects.length) {
    return <Card className="bg-white p-6"><p className="text-sm text-graphite-500">O diagnóstico aparece depois das primeiras questões respondidas: cada assunto estudado entra no mapa de domínio.</p></Card>;
  }
  return (
    <section aria-labelledby="diagnostico-titulo" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="diagnostico-titulo" className="text-xl font-bold">Diagnóstico</h2>
        <p className="text-sm text-graphite-500">{diagnosis.activeCount} de {diagnosis.maxActive} nivelamentos em andamento</p>
      </div>
      {full ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">Você já tem {diagnosis.maxActive} nivelamentos em andamento. Conclua um para começar outro: foco rende mais que muitas frentes.</p> : null}
      {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {diagnosis.subjects.map((d) => {
          const open = d.gaps.filter((g) => !g.inProgress);
          return (
            <Card key={d.subjectId} className="bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-bold">{d.subjectName}</h3>
                  <p className="text-xs text-graphite-500">{d.studiedTopics} assuntos estudados{d.averageMastery === null ? '' : ` · domínio médio ${d.averageMastery}`}</p>
                </div>
                {open.length && !full ? (
                  <Button size="sm" disabled={!!busy} onClick={() => void run(`track-${d.subjectId}`, async () => {
                    const t = await apiCreateLevelingTrack(getAccessToken() ?? '', { subjectId: d.subjectId });
                    return { plans: t.plans, message: `Trilha de ${d.subjectName} montada: ${t.plans.map((p) => p.topicName).join(' → ')}.${t.skipped.length ? ` Sem questões no banco para ${t.skipped.join(', ')}.` : ''}` };
                  })}><Route className="h-4 w-4" />{busy === `track-${d.subjectId}` ? 'Montando…' : 'Montar trilha'}</Button>
                ) : null}
              </div>
              {d.gaps.length ? (
                <ol className="mt-3 space-y-2">
                  {d.gaps.map((g) => (
                    <li key={g.topicId} className="rounded-xl border border-surface-line p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold">{g.topicName}</p>
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${g.severity === 'CRITICAL' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'}`}>{SEVERITY_LABEL[g.severity]}</span>
                      </div>
                      <p className="text-xs text-graphite-500">
                        Domínio {g.masteryScore} · {g.attempts} respostas{g.level ? ` · ${LEVEL_LABEL[g.level]}` : ''}
                      </p>
                      {foundationsHint(g) ? <p className="mt-1 text-xs text-graphite-600">{foundationsHint(g)}</p> : null}
                      {g.inProgress ? (
                        <p className="mt-1 text-xs font-semibold text-primary-700">Em nivelamento</p>
                      ) : !full ? (
                        <Button size="sm" variant="ghost" className="mt-1" disabled={!!busy} onClick={() => void run(g.topicId, async () => {
                          const p = await apiCreateLevelingPlan(getAccessToken() ?? '', { topicId: g.topicId });
                          return { plans: [p], message: `Nivelamento de ${p.topicName} criado.` };
                        })}>{busy === g.topicId ? 'Criando…' : 'Nivelar este assunto'}</Button>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : <p className="mt-3 text-sm text-emerald-800">Nenhuma lacuna nos assuntos estudados. Siga avançando.</p>}
            </Card>
          );
        })}
      </div>
    </section>
  );
}

/** /app/nivelamento — diagnóstico de lacunas e trilhas de nivelamento do aluno. */
export function LevelingPage() {
  const [plans, setPlans] = useState<LevelingPlan[] | null>(null);
  const [diagnosis, setDiagnosis] = useState<LevelingDiagnosis | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('plano');

  const load = useCallback(() => {
    apiMyLevelingPlans(getAccessToken() ?? '')
      .then(setPlans)
      .catch(() => setError('Não foi possível carregar seus nivelamentos.'));
    apiLevelingDiagnosis(getAccessToken() ?? '')
      .then(setDiagnosis)
      .catch(() => setDiagnosis({ activeCount: 0, maxActive: 3, subjects: [] }));
  }, []);
  useEffect(load, [load]);

  const replace = useCallback((p: LevelingPlan) => {
    setPlans((list) => (list ? (list.some((x) => x.id === p.id) ? list.map((x) => (x.id === p.id ? p : x)) : [p, ...list]) : list));
    if (p.id !== selectedId) setParams({ plano: p.id }, { replace: true });
  }, [selectedId, setParams]);
  const selected = plans?.find((p) => p.id === selectedId) ?? plans?.find((p) => p.status === 'ACTIVE') ?? null;

  function created(newPlans: LevelingPlan[], text: string) {
    setMessage(text);
    setPlans((list) => [...newPlans, ...(list ?? [])]);
    if (newPlans[0]) setParams({ plano: newPlans[0].id }, { replace: true });
    apiLevelingDiagnosis(getAccessToken() ?? '').then(setDiagnosis).catch(() => undefined);
  }

  return (
    <main className="min-h-screen bg-surface-card px-5 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} />Voltar à visão geral</Link>
        <header className="my-8">
          <h1 className="text-3xl font-bold">Nivelamento</h1>
          <p className="mt-3 max-w-3xl text-graphite-500">
            O nivelamento encontra os conteúdos em que você ainda tem lacunas e desenvolve o que falta para avançar: primeiro os fundamentos,
            depois questões da base ao avanço, uma consolidação alguns dias depois e a reavaliação do seu domínio.
            As lacunas aparecem na ordem da trilha de cada matéria, do que serve de base para o que depende dele.
          </p>
        </header>
        {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p> : null}
        {message ? <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p> : null}
        {!plans && !error ? <p role="status" className="text-sm text-graphite-500">Carregando…</p> : null}

        {plans && plans.length > 0 ? (
          <section aria-labelledby="meus-titulo" className="mb-10">
            <h2 id="meus-titulo" className="mb-3 text-xl font-bold">Meus nivelamentos</h2>
            <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
              <nav aria-label="Seus nivelamentos" className="space-y-2">
                {plans.map((p) => (
                  <button key={p.id} type="button" onClick={() => setParams({ plano: p.id }, { replace: true })}
                    className={`w-full rounded-xl border p-3 text-left text-sm ${selected?.id === p.id ? 'border-primary bg-white' : 'border-surface-line bg-white/60'}`}>
                    <p className="font-semibold">{p.topicName}</p>
                    <p className="text-xs text-graphite-500">{p.subjectName} · {PLAN_STATUS_LABEL[p.status]} · {planProgress(p)}%</p>
                  </button>
                ))}
              </nav>
              {selected ? <PlanDetail key={selected.id} plan={selected} onChange={replace} /> : null}
            </div>
          </section>
        ) : null}

        {diagnosis ? <DiagnosisPanel diagnosis={diagnosis} onCreated={created} /> : null}
      </div>
    </main>
  );
}
