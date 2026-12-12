import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { linePaths, shortDate } from '@/lib/mastery-evolution';
import {
  COMPETENCY_NAMES,
  formatChange,
  overallText,
  pct,
  trendLabel,
  trendTone,
  type Delta,
  type StudentEvolution,
  type Trend,
} from '@/lib/institution';

const TONE = { good: 'text-emerald-700', bad: 'text-red-700', neutral: 'text-graphite-500' } as const;
const BADGE = { good: 'bg-emerald-50 text-emerald-800', bad: 'bg-red-50 text-red-800', neutral: 'bg-surface-card text-graphite-600' } as const;
const WIDTH = 560;
const HEIGHT = 140;

function Change({ d, unit }: { d: Pick<Delta, 'change' | 'trend'>; unit: 'pp' | 'min' | 'count' | 'points' }) {
  return <span className={`text-xs font-semibold ${TONE[trendTone(d.trend)]}`}>{formatChange(d.change, unit)}</span>;
}

/** Evolução, estabilidade ou regressão, com ícone e cor (nunca posição diante de colegas). */
export function TrendBadge({ trend }: { trend: Trend }) {
  const Icon = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : Minus;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE[trendTone(trend)]}`}>
      <Icon size={12} aria-hidden="true" />{trendLabel(trend)}
    </span>
  );
}

function WeeklyChart({ weekly }: { weekly: StudentEvolution['weekly'] }) {
  const values = weekly.map((w) => w.accuracy);
  if (!values.some((v) => v !== null)) {
    return <p className="mt-3 text-sm text-graphite-500">O gráfico aparece depois das primeiras questões respondidas: cada semana com respostas vira um ponto.</p>;
  }
  const step = (WIDTH - 8) / Math.max(1, weekly.length - 1);
  const y = (v: number) => 4 + (HEIGHT - 8) * (1 - v / 100);
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT + 18}`}
      className="mt-4 w-full"
      role="img"
      aria-label={`Acerto por semana: ${weekly.map((w) => `${shortDate(w.weekStart)} ${w.accuracy === null ? 'sem respostas' : `${w.accuracy}%`}`).join(', ')}`}
    >
      {[25, 50, 75].map((line) => (
        <g key={line}>
          <line x1={0} x2={WIDTH} y1={y(line)} y2={y(line)} stroke="currentColor" className="text-surface-line" strokeDasharray="3 4" />
          <text x={WIDTH} y={y(line) - 3} textAnchor="end" className="fill-graphite-400 text-[9px]">{line}%</text>
        </g>
      ))}
      {linePaths(values, WIDTH, HEIGHT).map((d) => (
        <path key={d} d={d} fill="none" stroke="currentColor" className="text-primary-700" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {weekly.map((w, i) => (w.accuracy === null ? null : (
        <circle key={w.weekStart} cx={4 + i * step} cy={y(w.accuracy)} r={3.5} className="fill-primary-700">
          <title>{`Semana de ${shortDate(w.weekStart)}: ${w.accuracy}% em ${w.answered} respostas`}</title>
        </circle>
      )))}
      {weekly.map((w, i) => (i % 2 === 0 || i === weekly.length - 1 ? (
        <text key={`l-${w.weekStart}`} x={4 + i * step} y={HEIGHT + 14} textAnchor={i === 0 ? 'start' : i === weekly.length - 1 ? 'end' : 'middle'} className="fill-graphite-400 text-[10px]">
          {shortDate(w.weekStart)}
        </text>
      ) : null))}
    </svg>
  );
}

/**
 * Evolução individual: o aluno só com o próprio histórico. Usada pelo aluno
 * ("Minha evolução") e por professor e gestão, aluno por aluno.
 */
export function StudentEvolutionView({ data, own }: { data: StudentEvolution; own: boolean }) {
  const { self } = data;
  const days = data.period.days;
  const cards = [
    { label: 'Acerto nas questões', d: self.questionAccuracy, value: pct(self.questionAccuracy.current), unit: 'pp' as const },
    { label: 'Acerto nos simulados', d: self.simulationAccuracy, value: pct(self.simulationAccuracy.current), unit: 'pp' as const },
    { label: 'Questões respondidas', d: self.questionsAnswered, value: String(self.questionsAnswered.current ?? 0), unit: 'count' as const },
    { label: 'Tempo de estudo', d: self.studyMinutes, value: `${self.studyMinutes.current ?? 0} min`, unit: 'min' as const },
    { label: 'Média nas redações', d: self.essayAverage, value: self.essayAverage.current === null ? '—' : String(Math.round(self.essayAverage.current)), unit: 'points' as const },
  ];
  const summary = overallText(data.overall, days, own);

  return (
    <div>
      <section className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-4">
        <TrendBadge trend={data.overall} />
        <p className="text-sm">{summary}</p>
      </section>

      <section className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((k) => (
          <div key={k.label} className="rounded-2xl border bg-white p-4">
            <p className="text-xs text-graphite-500">{k.label}</p>
            <p className="mt-1 text-2xl font-bold">{k.value}</p>
            <Change d={k.d} unit={k.unit} /> <span className="text-xs text-graphite-400">vs. {days} dias anteriores</span>
          </div>
        ))}
      </section>

      <section className="mt-5 rounded-2xl border bg-white p-5">
        <h2 className="font-semibold">Acerto semana a semana</h2>
        <p className="text-xs text-graphite-500">Últimas 12 semanas, questões avulsas.</p>
        <WeeklyChart weekly={data.weekly} />
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-5">
          <h2 className="font-semibold">Por matéria</h2>
          {data.subjects.length ? (
            <ul className="mt-2 divide-y text-sm">
              {data.subjects.map((s) => (
                <li key={s.key} className="flex items-center justify-between gap-2 py-2">
                  <span>{s.label}</span>
                  <span className="flex items-center gap-2">{pct(s.current)} <Change d={s} unit="pp" /> <TrendBadge trend={s.trend} /></span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-graphite-500">Com 5 respostas de uma matéria no período, ela aparece aqui.</p>}
        </section>

        <section className="rounded-2xl border bg-white p-5">
          <h2 className="font-semibold">Por assunto</h2>
          {data.topics.length ? (
            <ul className="mt-2 max-h-80 divide-y overflow-y-auto text-sm">
              {data.topics.map((t) => (
                <li key={t.key} className="flex items-center justify-between gap-2 py-2">
                  <span>{t.label}<span className="block text-xs text-graphite-500">{t.subject} · {t.attempts} respostas</span></span>
                  <span className="flex shrink-0 items-center gap-2">{pct(t.current)} <Change d={t} unit="pp" /></span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-graphite-500">Com 3 respostas de um assunto no período, ele aparece aqui.</p>}
        </section>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-5">
          <h2 className="font-semibold">Simulados, um após o outro</h2>
          {data.simulations.length ? (
            <ul className="mt-2 divide-y text-sm">
              {[...data.simulations].reverse().map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 py-2">
                  <span>{s.title}<span className="block text-xs text-graphite-500">{new Date(s.submittedAt).toLocaleDateString('pt-BR')} · {s.correct}/{s.total}</span></span>
                  <span className="flex shrink-0 items-center gap-2">{pct(s.accuracy)} {s.change === null ? <span className="text-xs text-graphite-400">primeiro</span> : <Change d={s} unit="pp" />}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-graphite-500">Nenhum simulado entregue ainda.</p>}
          <p className="mt-2 text-xs text-graphite-400">Cada simulado é comparado com o anterior. Variações de até 3 p.p. contam como estabilidade.</p>
        </section>

        <section className="rounded-2xl border bg-white p-5">
          <h2 className="font-semibold">Competências da redação</h2>
          {data.competencies.length ? (
            <ul className="mt-2 divide-y text-sm">
              {data.competencies.map((c) => (
                <li key={c.competency} className="flex items-center justify-between gap-2 py-2">
                  <span><strong>{c.competency}</strong> {COMPETENCY_NAMES[c.competency]}</span>
                  <span className="flex shrink-0 items-center gap-2">{c.current ?? '—'} <Change d={c} unit="points" /></span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-graphite-500">Nenhuma redação corrigida neste período nem no anterior.</p>}
          <p className="mt-2 text-xs text-graphite-400">Média de 0 a 200 por competência. Variações de até 10 pontos contam como estabilidade.</p>
        </section>
      </div>
    </div>
  );
}
