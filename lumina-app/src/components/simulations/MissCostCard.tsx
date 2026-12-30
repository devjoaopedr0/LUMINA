import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { QuestionDifficulty, SimulationMiss } from '@/lib/api';
import { practiceLink } from '@/lib/incidence';

const DIFFICULTY: Record<QuestionDifficulty, string> = { FACIL: 'fácil', MEDIA: 'média', DIFICIL: 'difícil' };
const FIRST = 5;

/** Onde os pontos ficaram: cada erro e quanto a área subiria se só ele estivesse certo. */
export function MissCostCard({ misses }: { misses: SimulationMiss[] }) {
  const [all, setAll] = useState(false);
  if (!misses.length) return null;
  const easy = misses.filter((miss) => miss.difficulty === 'FACIL').length;
  const top = misses[0].points;
  return (
    <section aria-labelledby="custo-dos-erros" className="mb-4 rounded-xl border border-surface-line bg-white p-4 print:hidden">
      <h3 id="custo-dos-erros" className="font-bold text-graphite">Quanto custou cada erro</h3>
      <p className="mt-1 text-sm text-graphite-500">
        {easy > 0
          ? `${easy === 1 ? 'Uma questão que você errou era fácil' : `${easy} questões que você errou eram fáceis`}. Em geral são as que mais pesam na nota: comece por elas.`
          : 'Você não errou nenhuma questão fácil. Os pontos que faltam estão nas médias e difíceis.'}
      </p>
      <ol className="mt-3 space-y-3">
        {(all ? misses : misses.slice(0, FIRST)).map((miss) => (
          <li key={miss.position} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="w-24 shrink-0 font-bold text-graphite">+{miss.points} {miss.points === 1 ? 'ponto' : 'pontos'}</span>
            <span className="min-w-0 flex-1 basis-52">
              <span className="block text-graphite">Questão {miss.position} · {miss.topic ?? miss.subject}</span>
              <span className="block text-xs text-graphite-500">{miss.topic ? `${miss.subject} · ` : ''}{DIFFICULTY[miss.difficulty]}{miss.blank ? ' · em branco' : ''}</span>
              <span className="mt-1 block h-1.5 rounded bg-surface-card" aria-hidden>
                <span className="block h-1.5 rounded bg-primary" style={{ width: `${top ? (100 * miss.points) / top : 0}%` }} />
              </span>
            </span>
            {miss.subjectId && miss.topicId
              ? <Link to={practiceLink({ subjectId: miss.subjectId, topicId: miss.topicId })} aria-label={`Praticar ${miss.topic ?? miss.subject}, questão ${miss.position}`} className="font-semibold text-primary-700 underline">Praticar</Link>
              : null}
          </li>
        ))}
      </ol>
      {misses.length > FIRST && (
        <button type="button" onClick={() => setAll((open) => !open)} aria-expanded={all} className="mt-3 text-sm font-semibold text-primary-700 underline">
          {all ? 'Mostrar só os principais' : `Ver os ${misses.length} erros`}
        </button>
      )}
      <p className="mt-3 text-xs text-graphite-500">
        Quanto a nota da área subiria se só aquela questão estivesse certa. É uma estimativa, e os valores não se somam: a cada acerto a mais, a conta muda.
      </p>
    </section>
  );
}
