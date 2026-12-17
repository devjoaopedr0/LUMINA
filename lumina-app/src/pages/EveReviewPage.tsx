import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, BookOpenCheck, CheckSquare, Layers, Lightbulb, Moon, NotebookPen, Square } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { MyExamsCard } from '@/components/schedule/MyExamsCard';
import { FormulaMath } from '@/components/notebooks/FormulaMath';
import { getAccessToken } from '@/lib/auth';
import { apiGetErrorNotebook, apiGetFlashcardSummary, apiGetTopicMastery, apiListFormulas, apiListRepertoires, type ErrorNotebookEntry, type FlashcardSummary, type TopicMasteryEntry } from '@/lib/api';
import { rotuloMotivo } from '@/lib/error-notebook';
import { attentionTopics, checklistKey, errorsToReview, EVE_CHECKLIST, EVE_EXAMS, evePlan, formulasToReview, repertoiresToReview, showsFormulas, showsRepertoires, type EveExam } from '@/lib/eve-review';
import { countdownLabel, isOngoing, nextExam, type StudentExam } from '@/lib/exam-calendar';
import type { Formula, Repertoire } from '@/lib/notebooks';
import { localDateKey } from '@/lib/utils';

import { stemPreview } from "@/lib/question-text";
const token = () => getAccessToken() ?? '';
const EXAM_KEY = 'lumina:vespera:prova';

interface Material {
  mastery: TopicMasteryEntry[];
  errors: ErrorNotebookEntry[];
  formulas: Formula[];
  repertoires: Repertoire[];
  flashcards: FlashcardSummary | null;
}

function readExam(): EveExam {
  const saved = localStorage.getItem(EXAM_KEY);
  return saved === 'ENEM_DIA_1' || saved === 'ENEM_DIA_2' || saved === 'OUTRA' ? saved : 'ENEM_DIA_1';
}

export function EveReviewPage() {
  const [exam, setExam] = useState<EveExam>(readExam);
  const [upcoming, setUpcoming] = useState<StudentExam | null>(null);
  const [manualChoice, setManualChoice] = useState(false);
  const [material, setMaterial] = useState<Material | null>(null);
  const [failed, setFailed] = useState(false);
  const today = localDateKey();
  const [checked, setChecked] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(checklistKey(today)) ?? '[]'); } catch { return []; }
  });

  useEffect(() => {
    let active = true;
    // Cada parte é opcional: se uma falhar, o resto da revisão continua.
    Promise.allSettled([
      apiGetTopicMastery(token()),
      apiGetErrorNotebook(token(), { status: 'ABERTA', limit: 100 }),
      apiListFormulas(token(), { scope: 'mine' }),
      apiListRepertoires(token(), { scope: 'mine' }),
      apiGetFlashcardSummary(token()),
    ]).then(([mastery, errors, formulas, repertoires, flashcards]) => {
      if (!active) return;
      const value = <T,>(r: PromiseSettledResult<T>, fallback: T) => (r.status === 'fulfilled' ? r.value : fallback);
      setFailed([mastery, errors, formulas, repertoires, flashcards].some((r) => r.status === 'rejected'));
      setMaterial({
        mastery: value(mastery, []),
        errors: value(errors, null)?.items ?? [],
        formulas: value(formulas, []),
        repertoires: value(repertoires, []),
        flashcards: value(flashcards, null),
      });
    });
    return () => { active = false; };
  }, []);

  function chooseExam(next: EveExam) {
    setManualChoice(true);
    setExam(next);
    localStorage.setItem(EXAM_KEY, next);
  }

  /** A prova marcada mais próxima escolhe o foco, até o aluno trocar à mão. */
  function examsChanged(list: StudentExam[]) {
    const next = nextExam(list, today);
    setUpcoming(next);
    if (next && !manualChoice) setExam(next.focus);
  }

  function toggle(item: string) {
    setChecked((list) => {
      const next = list.includes(item) ? list.filter((i) => i !== item) : [...list, item];
      localStorage.setItem(checklistKey(today), JSON.stringify(next));
      return next;
    });
  }

  const picked = useMemo(() => {
    if (!material) return null;
    return {
      topics: attentionTopics(material.mastery, exam),
      errors: errorsToReview(material.errors, exam),
      formulas: showsFormulas(exam) ? formulasToReview(material.formulas) : [],
      repertoires: showsRepertoires(exam) ? repertoiresToReview(material.repertoires) : [],
    };
  }, [material, exam]);

  const plan = picked && material
    ? evePlan(exam, { errors: picked.errors.length, formulas: picked.formulas.length, repertoires: picked.repertoires.length, flashcardsDue: material.flashcards?.due ?? 0 })
    : [];
  const totalMinutes = plan.reduce((sum, s) => sum + s.minutes, 0);

  return (
    <main className="min-h-screen bg-surface-card px-5 pb-28 pt-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} />Voltar à visão geral</Link>
        <header className="my-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold"><Moon className="text-primary-600" />Revisão de véspera</h1>
          <p className="mt-3 max-w-3xl text-graphite-500">
            Na véspera, o que mais ajuda é rever o que você já estudou e descansar. Separamos um material curto,
            só com o que é seu: seus erros, suas fórmulas, seus repertórios. Nada de conteúdo novo hoje.
          </p>
        </header>

        <MyExamsCard onChange={examsChanged} />

        <fieldset className="mb-6">
          <legend className="mb-2 text-sm font-semibold">Qual é a prova de amanhã?</legend>
          {upcoming ? (
            <p className="mb-3 text-sm text-graphite-500">
              Sua próxima prova é <strong className="text-graphite">{upcoming.title}</strong> ({countdownLabel(upcoming.daysLeft, isOngoing(upcoming, today)).toLowerCase()}).
              {manualChoice ? ' Você escolheu outro foco abaixo.' : ' O foco abaixo já segue essa prova.'}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-3">
            {(Object.keys(EVE_EXAMS) as EveExam[]).map((key) => (
              <button key={key} type="button" aria-pressed={exam === key} onClick={() => chooseExam(key)}
                className={`rounded-2xl border p-4 text-left ${exam === key ? 'border-graphite bg-graphite text-white' : 'border-surface-line bg-white'}`}>
                <span className="block font-semibold">{EVE_EXAMS[key].label}</span>
                <span className={`mt-1 block text-xs ${exam === key ? 'text-white/70' : 'text-graphite-500'}`}>{EVE_EXAMS[key].description}</span>
              </button>
            ))}
          </div>
        </fieldset>

        {failed ? <p role="status" className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Uma parte do material não carregou. O resto da revisão está abaixo.</p> : null}
        {!picked ? <p role="status" className="text-sm text-graphite-500">Separando seu material…</p> : (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <div className="space-y-6">
              <Card className="bg-white">
                <h2 className="text-lg font-semibold">Roteiro de hoje{totalMinutes ? ` · cerca de ${totalMinutes} min` : ''}</h2>
                <ol className="mt-3 space-y-3">
                  {plan.map((step, i) => (
                    <li key={step.title} className="flex gap-3">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/20 text-sm font-semibold">{i + 1}</span>
                      <div>
                        <p className="font-semibold">{step.title}{step.minutes ? <span className="font-normal text-graphite-500"> · {step.minutes} min</span> : null}</p>
                        <p className="text-sm text-graphite-500">{step.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>

              <Card className="bg-white">
                <h2 className="flex items-center gap-2 text-lg font-semibold"><NotebookPen size={18} />Seus erros para rever</h2>
                {picked.errors.length === 0 ? <p className="mt-2 text-sm text-graphite-500">Nenhum erro em aberto nas matérias dessa prova.</p> : (
                  <ul className="mt-3 divide-y divide-surface-line">
                    {picked.errors.map((e) => (
                      <li key={e.questionId} className="py-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">{e.subject} · {e.topic}{e.wrongAttempts > 1 ? ` · errou ${e.wrongAttempts} vezes` : ''}</p>
                        <p className="mt-1 line-clamp-3 text-sm">{stemPreview(e.stem)}</p>
                        <p className="mt-1 text-xs text-graphite-500">Motivo: {rotuloMotivo(e.reason)}{e.notes ? ` · Sua anotação: ${e.notes}` : ''}</p>
                      </li>
                    ))}
                  </ul>
                )}
                <Link to="/app/caderno-de-erros" className="mt-3 inline-block text-sm font-semibold text-primary-700 underline">Abrir o caderno de erros</Link>
              </Card>

              {showsFormulas(exam) ? (
                <Card className="bg-white">
                  <h2 className="flex items-center gap-2 text-lg font-semibold"><Lightbulb size={18} />Fórmulas</h2>
                  {picked.formulas.length === 0 ? <p className="mt-2 text-sm text-graphite-500">Você ainda não tem fórmulas no seu caderno.</p> : (
                    <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                      {picked.formulas.map((f) => (
                        <li key={f.id} className="rounded-xl border border-surface-line p-3">
                          <p className="text-sm font-semibold">{f.name}</p>
                          <FormulaMath text={f.latex} className="mt-2" />
                          {f.whenToUse ? <p className="mt-2 text-xs text-graphite-500">Quando usar: {f.whenToUse}</p> : null}
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link to="/app/caderno-formulas" className="mt-3 inline-block text-sm font-semibold text-primary-700 underline">Abrir o caderno de fórmulas</Link>
                </Card>
              ) : null}

              {showsRepertoires(exam) ? (
                <Card className="bg-white">
                  <h2 className="flex items-center gap-2 text-lg font-semibold"><BookOpenCheck size={18} />Repertórios para a redação</h2>
                  {picked.repertoires.length === 0 ? <p className="mt-2 text-sm text-graphite-500">Você ainda não tem repertórios no seu caderno.</p> : (
                    <ul className="mt-3 space-y-3">
                      {picked.repertoires.map((r) => (
                        <li key={r.id} className="rounded-xl border border-surface-line p-3">
                          <p className="text-sm font-semibold">{r.title}{r.author ? <span className="font-normal text-graphite-500"> · {r.author}</span> : null}</p>
                          <p className="mt-1 line-clamp-2 text-sm text-graphite-500">{r.summary}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link to="/app/caderno-repertorio" className="mt-3 inline-block text-sm font-semibold text-primary-700 underline">Abrir o caderno de repertórios</Link>
                </Card>
              ) : null}
            </div>

            <aside className="space-y-6">
              <Card className="bg-white">
                <h2 className="text-lg font-semibold">Para levar amanhã</h2>
                <ul className="mt-3 space-y-2">
                  {EVE_CHECKLIST.map((item) => {
                    const done = checked.includes(item);
                    return (
                      <li key={item}>
                        <button type="button" role="checkbox" aria-checked={done} onClick={() => toggle(item)} className="flex w-full items-start gap-2 text-left text-sm">
                          {done ? <CheckSquare size={18} className="mt-0.5 shrink-0 text-success" /> : <Square size={18} className="mt-0.5 shrink-0 text-graphite-400" />}
                          <span className={done ? 'text-graphite-500 line-through' : ''}>{item}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3 text-xs text-graphite-500">Confira as regras oficiais da sua prova: o que pode levar muda de uma para outra.</p>
              </Card>

              <Card className="bg-white">
                <h2 className="flex items-center gap-2 text-lg font-semibold"><AlertTriangle size={18} />Pontos de atenção</h2>
                {picked.topics.length === 0 ? <p className="mt-2 text-sm text-graphite-500">Nenhum assunto em alerta nessa prova.</p> : (
                  <ul className="mt-3 space-y-2 text-sm">
                    {picked.topics.map((t) => <li key={t.topicId}><span className="font-semibold">{t.topic}</span> <span className="text-graphite-500">· {t.subject}</span></li>)}
                  </ul>
                )}
                <p className="mt-3 text-xs text-graphite-500">Só para ter em mente. Hoje não é dia de aprender esses assuntos do zero.</p>
              </Card>

              {material?.flashcards?.due ? (
                <Card className="bg-white">
                  <h2 className="flex items-center gap-2 text-lg font-semibold"><Layers size={18} />Flashcards</h2>
                  <p className="mt-2 text-sm text-graphite-500">{material.flashcards.due} vencem hoje.</p>
                  <Link to="/app/flashcards" className="mt-2 inline-block text-sm font-semibold text-primary-700 underline">Revisar agora</Link>
                </Card>
              ) : null}
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
