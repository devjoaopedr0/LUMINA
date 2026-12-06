import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Award, CheckCircle2, Flame, Lock, Sparkles, Target } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { getAccessToken } from '@/lib/auth';
import { apiGamification } from '@/lib/api';
import { CATEGORY_LABEL, formatNumber, groupAchievements, levelPercent, streakMessage, XP_SOURCES, type GamificationView } from '@/lib/gamification';

const dateBr = (key: string) => key.split('-').reverse().slice(0, 2).join('/');

export function AchievementsPage() {
  const [data, setData] = useState<GamificationView | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiGamification(getAccessToken() ?? '')
      .then((view) => { if (active) setData(view); })
      .catch((e) => { if (active) setError(e instanceof Error ? e.message : 'Não foi possível carregar suas conquistas.'); });
    return () => { active = false; };
  }, []);

  const earned = data?.achievements.filter((a) => a.earned).length ?? 0;

  return (
    <main className="min-h-screen bg-surface-card px-5 pb-28 pt-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} />Voltar à visão geral</Link>
        <header className="my-8">
          <h1 className="text-3xl font-bold">Nível e conquistas</h1>
          <p className="mt-3 max-w-3xl text-graphite-500">
            Seu progresso vem do que você já faz na Lumina. Isso é só seu: ninguém mais vê, e não há ranking.
            O tempo de estudo conta até 10 horas por dia, porque descansar também faz parte.
          </p>
        </header>

        {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p> : null}
        {!data && !error ? <p role="status" className="text-sm text-graphite-500">Carregando…</p> : null}

        {data ? (
          <div className="space-y-6">
            <div className="grid gap-6 md:grid-cols-2">
              <Card className="bg-white">
                <p className="flex items-center gap-2 text-sm font-semibold text-graphite-500"><Sparkles size={16} className="text-primary-600" />Nível</p>
                <p className="mt-2 text-4xl font-bold">{data.level.level}</p>
                <div className="mt-4 h-3 overflow-hidden rounded-full bg-surface-card" role="progressbar" aria-label="Progresso até o próximo nível" aria-valuemin={0} aria-valuemax={100} aria-valuenow={levelPercent(data.level)}>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${levelPercent(data.level)}%` }} />
                </div>
                <p className="mt-2 text-sm text-graphite-500">{formatNumber(data.level.current)} de {formatNumber(data.level.needed)} XP para o nível {data.level.level + 1} · {formatNumber(data.xp.total)} XP no total</p>
                <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  {XP_SOURCES.map((s) => (
                    <li key={s.key} className="flex justify-between"><span className="text-graphite-500">{s.label}</span><span className="font-semibold">{formatNumber(data.xp[s.key])}</span></li>
                  ))}
                </ul>
              </Card>

              <Card className="bg-white">
                <p className="flex items-center gap-2 text-sm font-semibold text-graphite-500"><Flame size={16} className="text-primary-600" />Sequência de estudos</p>
                <p className="mt-2 text-4xl font-bold">{data.streak.current} <span className="text-lg font-semibold text-graphite-500">{data.streak.current === 1 ? 'dia' : 'dias'}</span></p>
                <p className="mt-2 text-sm text-graphite-500">{streakMessage(data.streak)}</p>
                <p className="mt-4 text-sm">Maior sequência: <span className="font-semibold">{data.streak.longest} {data.streak.longest === 1 ? 'dia' : 'dias'}</span></p>
                <p className="mt-1 text-xs text-graphite-500">Um dia conta com 15 minutos de estudo ou 5 questões respondidas.</p>
              </Card>
            </div>

            <Card className="bg-white">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Target size={18} />Missões da semana <span className="text-sm font-normal text-graphite-500">· {dateBr(data.week.start)} a {dateBr(data.week.end)}</span></h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {data.week.missions.map((m) => (
                  <li key={m.code} className={`rounded-xl border p-3 ${m.done ? 'border-success/40 bg-success/5' : 'border-surface-line'}`}>
                    <p className="flex items-center gap-2 text-sm font-semibold">{m.done ? <CheckCircle2 size={16} className="text-success" /> : null}{m.title}</p>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-card">
                      <div className={`h-full rounded-full ${m.done ? 'bg-success' : 'bg-primary'}`} style={{ width: `${Math.round((m.progress / m.target) * 100)}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-graphite-500">{m.progress} de {m.target}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-graphite-500">As missões recomeçam toda segunda-feira. Quer um alvo seu? Crie em <Link to="/app/metas" className="underline">Minhas metas</Link>.</p>
            </Card>

            <section aria-label="Conquistas">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><Award size={18} />Conquistas <span className="text-sm font-normal text-graphite-500">· {earned} de {data.achievements.length}</span></h2>
              <div className="mt-4 space-y-5">
                {groupAchievements(data.achievements).map(([category, list]) => (
                  <div key={category}>
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-graphite-500">{CATEGORY_LABEL[category]}</h3>
                    <ul className="mt-2 grid gap-3 sm:grid-cols-3">
                      {list.map((a) => (
                        <li key={a.code} className={`rounded-xl border bg-white p-3 ${a.earned ? 'border-primary' : 'border-surface-line opacity-70'}`}>
                          <p className="flex items-center gap-2 text-sm font-semibold">
                            {a.earned ? <Award size={16} className="text-primary-600" /> : <Lock size={14} className="text-graphite-400" />}
                            {a.title}
                          </p>
                          <p className="mt-1 text-xs text-graphite-500">{a.description}</p>
                          {!a.earned ? <p className="mt-1 text-xs text-graphite-500">{formatNumber(a.progress)} de {formatNumber(a.target)}</p> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </main>
  );
}
