import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Modal } from '@/components/notebooks/Modal';
import { AlternativeText, QuestionStem } from '@/components/question/QuestionStem';
import { Button } from '@/components/ui/Button';
import { ADAPTATION_GOALS, MAX_ALTERNATIVES, MIN_ALTERNATIVES, NOTE_MAX, draftProblem, withAlternativeText, withCorrect, type AdaptationGoal, type AdaptationPreview, type AdaptedDraft } from '@/lib/adapt-question';
import { ApiError, apiManualAdaptation, apiPreviewAdaptation, apiSaveAdaptation, type Question } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { ROTULO_DIFICULDADE } from '@/lib/question-labels';

const letter = (i: number) => String.fromCharCode(65 + i);
const field = 'mt-1 w-full rounded-lg border border-surface-line bg-white p-2 text-sm';

function Version({ questionId, stem, alternatives, explanation }: { questionId: string; stem: string; alternatives: { text: string; isCorrect: boolean }[]; explanation?: string | null }) {
  return (
    <div className="mt-2">
      <QuestionStem questionId={questionId} stem={stem} alternatives={alternatives} />
      <ol className="mt-3 space-y-1.5">
        {alternatives.map((a, i) => (
          <li key={i} className={`flex gap-2 rounded-lg px-2 py-1 text-sm ${a.isCorrect ? 'bg-success/10' : ''}`}>
            <span className="font-semibold">{letter(i)})</span>
            <AlternativeText questionId={questionId} text={a.text} />
            {a.isCorrect ? <span className="ml-auto shrink-0 text-xs font-semibold text-success">correta</span> : null}
          </li>
        ))}
      </ol>
      {explanation ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium text-graphite-600">Resolução</summary>
          <QuestionStem questionId={questionId} stem={explanation} className="mt-2" />
        </details>
      ) : null}
    </div>
  );
}

/**
 * Adaptar uma questão para os alunos: com a LuminIA (escolhe o objetivo) ou
 * mudando por conta própria. Compara com a original, edita e só então salva.
 * A original não muda.
 */
export function AdaptQuestionDialog({ questionId, saveLabel = 'Salvar questão adaptada', onSaved, onClose }: { questionId: string; saveLabel?: string; onSaved: (question: Question) => void; onClose: () => void }) {
  const [goal, setGoal] = useState<AdaptationGoal | null>(null);
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<AdaptationPreview | null>(null);
  const [draft, setDraft] = useState<AdaptedDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'preview' | 'manual' | 'save' | null>(null);
  const [error, setError] = useState('');

  const problem = draft ? draftProblem(draft) : null;
  // A conferência da LuminIA vale para a versão que ela leu, não para a editada.
  const edited = Boolean(preview && draft && (draft.stem !== preview.adapted.stem || JSON.stringify(draft.alternatives) !== JSON.stringify(preview.adapted.alternatives)));

  const manual = preview?.goal === 'MANUAL';
  const changed = edited || Boolean(preview && draft && (draft.explanation !== preview.adapted.explanation || draft.difficulty !== preview.adapted.difficulty));

  function close() {
    if (busy === 'save') return;
    if (draft && (!manual || changed) && !window.confirm('Fechar sem salvar a questão adaptada?')) return;
    onClose();
  }

  function restart() {
    if (changed && !window.confirm('Descartar o que você mudou?')) return;
    setPreview(null);
    setDraft(null);
    setError('');
  }

  async function start(mode: 'preview' | 'manual') {
    if (mode === 'preview' && !goal) return setError('Escolha o que você quer mudar.');
    setBusy(mode);
    setError('');
    try {
      const token = getAccessToken() ?? '';
      const result = mode === 'manual' || !goal
        ? await apiManualAdaptation(token, questionId)
        : await apiPreviewAdaptation(token, { questionId, goal, ...(note.trim() ? { note: note.trim() } : {}) });
      const { stem, explanation, difficulty, alternatives } = result.adapted;
      setPreview(result);
      setDraft({ stem, explanation, difficulty, alternatives });
      setEditing(mode === 'manual');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível abrir a adaptação. Tente novamente.');
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!draft || !preview || problem) return;
    setBusy('save');
    setError('');
    try {
      onSaved(await apiSaveAdaptation(getAccessToken() ?? '', { questionId, goal: preview.goal, ...draft }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível salvar. Tente novamente.');
      setBusy(null);
    }
  }

  const setAlternatives = (change: (list: AdaptedDraft['alternatives']) => AdaptedDraft['alternatives']) =>
    setDraft((d) => d && { ...d, alternatives: change(d.alternatives) });

  return (
    <Modal title="Adaptar para meus alunos" onClose={close} wide>
      {!preview || !draft ? (
        <form onSubmit={(e) => { e.preventDefault(); void start('preview'); }}>
          <fieldset disabled={Boolean(busy)}>
            <legend className="text-sm font-medium">O que você quer mudar?</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {ADAPTATION_GOALS.map((g) => (
                <label key={g.value} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${goal === g.value ? 'border-graphite bg-primary/10' : 'border-surface-line'}`}>
                  <input type="radio" name="goal" checked={goal === g.value} onChange={() => { setGoal(g.value); setError(''); }} className="mt-0.5 accent-graphite" />
                  <span><span className="block font-semibold">{g.label}</span><span className="block text-graphite-500">{g.description}</span></span>
                </label>
              ))}
            </div>
            <label className="mt-4 block text-sm font-medium">Algo mais a considerar? <span className="font-normal text-graphite-500">(opcional)</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={NOTE_MAX} rows={2} placeholder="Ex.: usar um exemplo do dia a dia" className={field} />
            </label>
            <p className="mt-1 text-xs text-graphite-500">Não escreva nome nem diagnóstico de aluno.</p>
          </fieldset>
          {error ? <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button type="submit" disabled={Boolean(busy)}>
              {busy === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {busy === 'preview' ? 'Adaptando… pode levar um minuto' : 'Adaptar questão'}
            </Button>
            <Button variant="outline" disabled={Boolean(busy)} onClick={() => void start('manual')} type="button">
              {busy === 'manual' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Pencil className="h-4 w-4" />}
              Editar eu mesmo
            </Button>
          </div>
          <p className="mt-2 text-xs text-graphite-500">Em "Editar eu mesmo", você troca o enunciado, as alternativas e a resposta certa sem usar a LuminIA.</p>
        </form>
      ) : (
        <div>
          {preview.adapted.changes ? <p className="text-sm"><span className="font-semibold">O que mudou:</span> {preview.adapted.changes}</p> : null}
          {edited ? (
            <p className="mt-2 text-sm text-graphite-600">Você editou esta versão. Confira o gabarito e a resolução antes de salvar.</p>
          ) : manual ? (
            <p className="mt-2 text-sm text-graphite-600">Troque o que quiser: enunciado, alternativas, resposta certa ou resolução.</p>
          ) : preview.check.status === 'OK' ? (
            <p className="mt-2 flex items-start gap-2 text-sm text-graphite-600"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />A LuminIA resolveu a nova versão e chegou ao mesmo gabarito. Leia antes de usar.</p>
          ) : (
            <p className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{preview.check.note}</p>
          )}

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <section aria-labelledby="adapted-version" className="min-w-0 rounded-2xl border border-graphite/30 p-4 md:order-2">
              <div className="flex items-center justify-between gap-2">
                <h3 id="adapted-version" className="font-semibold">Versão adaptada</h3>
                <button type="button" onClick={() => setEditing((v) => !v)} className="inline-flex items-center gap-1 text-sm font-semibold underline"><Pencil className="h-3.5 w-3.5" />{editing ? 'Ver pronta' : 'Editar'}</button>
              </div>
              {editing ? (
                <div className="mt-3 space-y-3 text-sm">
                  <label className="block">Enunciado
                    <textarea value={draft.stem} onChange={(e) => setDraft({ ...draft, stem: e.target.value })} rows={9} maxLength={12000} className={field} />
                  </label>
                  {preview.hasImage ? <p className="text-xs text-graphite-500">Os trechos que começam com ![ são as figuras. Mantenha-os para elas aparecerem.</p> : null}
                  <fieldset>
                    <legend>Alternativas <span className="text-graphite-500">(marque a correta)</span></legend>
                    {draft.alternatives.map((a, i) => (
                      <div key={i} className="mt-1.5 flex items-center gap-2">
                        <input type="radio" name="correct" aria-label={`${letter(i)} é a correta`} checked={a.isCorrect} onChange={() => setAlternatives((list) => withCorrect(list, i))} className="accent-graphite" />
                        <input aria-label={`Alternativa ${letter(i)}`} value={a.text} onChange={(e) => { const text = e.target.value; setAlternatives((list) => withAlternativeText(list, i, text)); }} maxLength={1500} className="w-full min-w-0 rounded-lg border border-surface-line p-2" />
                        <button type="button" aria-label={`Tirar a alternativa ${letter(i)}`} disabled={draft.alternatives.length <= MIN_ALTERNATIVES} onClick={() => setAlternatives((list) => list.filter((_, j) => j !== i))} className="rounded-full p-1.5 text-graphite-400 hover:text-red-700 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    ))}
                    {draft.alternatives.length < MAX_ALTERNATIVES ? (
                      <button type="button" onClick={() => setAlternatives((list) => [...list, { text: '', isCorrect: false }])} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline"><Plus className="h-3 w-3" />Adicionar alternativa</button>
                    ) : null}
                  </fieldset>
                  <label className="block">Resolução
                    <textarea value={draft.explanation} onChange={(e) => setDraft({ ...draft, explanation: e.target.value })} rows={4} maxLength={6000} className={field} />
                  </label>
                </div>
              ) : (
                <Version questionId={preview.original.id} stem={draft.stem} alternatives={draft.alternatives} explanation={draft.explanation} />
              )}
              <label className="mt-3 block text-sm">Dificuldade
                <select value={draft.difficulty} onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as AdaptedDraft['difficulty'] })} className={field}>
                  {(['FACIL', 'MEDIA', 'DIFICIL'] as const).map((d) => <option key={d} value={d}>{ROTULO_DIFICULDADE[d]}</option>)}
                </select>
              </label>
            </section>
            <section aria-labelledby="original-version" className="min-w-0 rounded-2xl bg-surface-card p-4 md:order-1">
              <h3 id="original-version" className="font-semibold">Original <span className="font-normal text-graphite-500">· {preview.original.exam}{preview.original.year ? ` ${preview.original.year}` : ''}</span></h3>
              <Version questionId={preview.original.id} stem={preview.original.stem} alternatives={preview.original.alternatives} explanation={preview.original.explanation} />
            </section>
          </div>

          {error || problem ? <p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error || problem}</p> : null}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => void save()} disabled={Boolean(busy) || Boolean(problem) || (manual && !changed)}>
              {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{saveLabel}
            </Button>
            <Button variant="outline" disabled={Boolean(busy)} onClick={restart}>Adaptar de outro jeito</Button>
          </div>
          <p className="mt-3 text-xs text-graphite-500">A questão original não muda. A adaptada fica no seu espaço, e os alunos só a veem quando você a usa em uma prova ou lista.</p>
        </div>
      )}
    </Modal>
  );
}
