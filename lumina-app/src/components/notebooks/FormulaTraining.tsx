import { useState } from 'react';
import { Check, Eye, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { FormulaMath } from '@/components/notebooks/FormulaMath';
import { Modal } from '@/components/notebooks/Modal';
import { answerCard, startTraining, trainingChanges } from '@/lib/formula-training';
import { DISCIPLINE_LABEL, type Formula } from '@/lib/notebooks';

/**
 * Treino de memorização: o aluno vê o nome, tenta lembrar, confere e diz se
 * sabia. Nada muda no caderno até ele confirmar no resumo.
 */
export function FormulaTraining({ items, onApply, onClose }: {
  items: Formula[];
  onApply: (changes: { id: string; isMemorized: boolean }[]) => Promise<void>;
  onClose: () => void;
}) {
  const [state, setState] = useState(() => startTraining(items));
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const current = items.find((f) => f.id === state.queue[0]);
  const done = state.total - state.queue.length;

  const answer = (knew: boolean) => {
    setState((s) => answerCard(s, knew));
    setRevealed(false);
  };

  if (current) {
    return (
      <Modal title="Treinar fórmulas" onClose={onClose}>
        <p className="text-sm text-graphite-500" role="status">{done} de {state.total} concluídas</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-card">
          <div className="h-full bg-primary transition-all" style={{ width: `${(done / state.total) * 100}%` }} />
        </div>
        <div className="mt-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-graphite-400">{DISCIPLINE_LABEL[current.discipline]}{current.topic ? ` · ${current.topic}` : ''}</p>
          <p className="mt-2 text-2xl font-bold">{current.name}</p>
          {current.whenToUse ? <p className="mx-auto mt-2 max-w-md text-sm text-graphite-500">{current.whenToUse}</p> : null}
        </div>
        {revealed ? (
          <>
            <FormulaMath text={current.latex} className="mt-6 rounded-2xl bg-surface-card p-5 text-center text-lg" />
            {current.variables ? <p className="mt-3 whitespace-pre-wrap text-sm text-graphite-600">{current.variables}</p> : null}
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <Button variant="outline" onClick={() => answer(false)}><RotateCcw className="h-4 w-4" />Ainda não sabia</Button>
              <Button onClick={() => answer(true)}><Check className="h-4 w-4" />Sabia</Button>
            </div>
          </>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-surface-line p-6 text-center">
            <p className="text-sm text-graphite-500">Escreva a fórmula no papel antes de conferir.</p>
            <Button className="mt-4" onClick={() => setRevealed(true)}><Eye className="h-4 w-4" />Mostrar fórmula</Button>
          </div>
        )}
      </Modal>
    );
  }

  const missed = items.filter((f) => state.firstTry[f.id] === false);
  const changes = trainingChanges(items, state.firstTry);
  const learned = changes.filter((c) => c.isMemorized).length;
  const back = changes.length - learned;

  async function apply() {
    setBusy(true);
    setError('');
    try {
      await onApply(changes);
      onClose();
    } catch {
      setError('Não foi possível atualizar o caderno. Tente de novo.');
      setBusy(false);
    }
  }

  return (
    <Modal title="Resultado do treino" onClose={onClose}>
      <p className="text-3xl font-bold">{state.total - missed.length} de {state.total}</p>
      <p className="text-sm text-graphite-500">fórmulas lembradas na primeira tentativa</p>
      {missed.length ? (
        <div className="mt-5">
          <h3 className="text-sm font-bold">Para rever</h3>
          <ul className="mt-2 space-y-2">
            {missed.map((f) => (
              <li key={f.id} className="rounded-xl bg-surface-card p-3">
                <p className="text-sm font-semibold">{f.name}</p>
                <FormulaMath text={f.latex} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {changes.length ? (
        <div className="mt-5 rounded-xl border border-surface-line p-4 text-sm">
          {learned ? <p>{learned} {learned === 1 ? 'passa' : 'passam'} para “Já sei de cor”.</p> : null}
          {back ? <p>{back} {back === 1 ? 'volta' : 'voltam'} para as que faltam decorar.</p> : null}
        </div>
      ) : null}
      {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
      <div className="mt-6 flex flex-wrap gap-3">
        {changes.length ? <Button disabled={busy} onClick={() => void apply()}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Atualizar meu caderno</Button> : null}
        <Button variant="outline" disabled={busy} onClick={() => { setState(startTraining(items)); setRevealed(false); }}>Treinar de novo</Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{changes.length ? 'Sair sem atualizar' : 'Fechar'}</Button>
      </div>
    </Modal>
  );
}
