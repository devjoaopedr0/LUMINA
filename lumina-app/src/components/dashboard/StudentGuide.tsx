import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Circle, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { FirstStep, NextStep } from '@/lib/next-step';

/**
 * Próximo passo do aluno, dentro do topo do painel: uma atividade, o motivo
 * e o botão. Os outros passos aparecem como "depois".
 */
export function NextStepPanel({ steps, loading, failed, onSelect }: { steps: NextStep[]; loading: boolean; failed: boolean; onSelect?: (step: NextStep) => void }) {
  if (loading) {
    return (
      <div role="status" aria-label="Carregando o próximo passo" className="mt-6 space-y-3">
        <div className="h-6 w-2/3 animate-pulse rounded-lg bg-white/10" />
        <div className="h-4 w-full max-w-xl animate-pulse rounded-lg bg-white/10" />
      </div>
    );
  }
  if (failed) {
    return (
      <div role="alert" className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/75">
        Não foi possível carregar seus dados agora, então não dá para recomendar o próximo passo.
        <button type="button" onClick={() => window.location.reload()} className="ml-2 font-semibold text-primary underline underline-offset-2">Tentar de novo</button>
      </div>
    );
  }
  const [main, ...later] = steps;
  if (!main) return null;
  return (
    <div className="mt-6" aria-labelledby="next-step-title">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Próximo passo</p>
      <h2 id="next-step-title" className="mt-2 text-xl font-semibold sm:text-2xl">{main.title}</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/70 sm:text-base">{main.reason}</p>
      <Link to={main.to} onClick={() => onSelect?.(main)} className="mt-5 inline-flex w-full sm:w-auto">
        <Button className="w-full sm:w-auto">{main.action}<ArrowRight className="h-4 w-4" /></Button>
      </Link>
      {later.length > 0 && (
        <div className="mt-6 border-t border-white/10 pt-4">
          <p className="text-xs font-semibold text-white/50">Depois</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {later.map((step) => (
              <li key={step.key}>
                <Link to={step.to} onClick={() => onSelect?.(step)} className="group block rounded-xl border border-white/10 p-3 transition hover:border-primary/60">
                  <span className="flex items-center justify-between gap-3 text-sm font-semibold">{step.title}<ArrowRight className="h-4 w-4 shrink-0 text-primary transition group-hover:translate-x-0.5" /></span>
                  <span className="mt-1 block text-xs leading-relaxed text-white/55">{step.reason}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Lista de primeiros passos do aluno novo; some quando os obrigatórios estão feitos. */
export function FirstStepsCard({ steps, onHide }: { steps: FirstStep[]; onHide: () => void }) {
  const done = steps.filter((s) => s.done).length;
  return (
    <Card className="mt-6 bg-white" aria-labelledby="first-steps-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="first-steps-title" className="text-lg font-semibold text-graphite">Primeiros passos</h2>
          <p className="mt-1 text-xs text-graphite-400">{done} de {steps.length} feitos. Com eles, as recomendações passam a seguir o seu objetivo e o seu nível.</p>
        </div>
        <button type="button" onClick={onHide} aria-label="Ocultar primeiros passos" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-graphite-400 hover:bg-surface-card hover:text-graphite">
          <X className="h-4 w-4" />
        </button>
      </div>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.key}>
            <Link to={step.to} className={`flex h-full gap-3 rounded-xl border p-4 transition ${step.done ? 'border-success/30 bg-success/5' : 'border-surface-line hover:border-primary/50 hover:bg-primary/5'}`}>
              {step.done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-graphite-300" aria-hidden />}
              <span>
                <span className="block text-sm font-semibold text-graphite">
                  {index + 1}. {step.title}
                  {step.optional ? <span className="ml-1 text-xs font-normal text-graphite-400">(opcional)</span> : null}
                  <span className="sr-only">{step.done ? ' — feito' : ' — pendente'}</span>
                </span>
                <span className="mt-1 block text-xs leading-relaxed text-graphite-500">{step.detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
