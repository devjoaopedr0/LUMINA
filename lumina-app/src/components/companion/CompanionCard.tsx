import { Link } from 'react-router-dom';
import { Card } from '@/components/ui/Card';
import { usePreferences } from '@/contexts/PreferencesContext';
import type { TopicMasteryEntry } from '@/lib/api';
import { COMPANION_AREAS, companionLight, STAGE_LABEL } from '@/lib/companion';
import { Companion } from './Companion';

/** Personagem no painel. `mastery` null = o mapa de domínio não carregou. */
export function CompanionCard({ mastery, loading }: { mastery: TopicMasteryEntry[] | null; loading: boolean }) {
  const { companion } = usePreferences().preferences;
  if (!companion) return (
    <section className="mt-6" aria-label="Seu personagem">
      <Card className="flex flex-col items-center gap-4 bg-white sm:flex-row">
        <Companion kind="VAGALUME" className="h-24 w-24 shrink-0" />
        <div className="flex-1 text-center sm:text-left">
          <h2 className="text-lg font-semibold text-graphite">Escolha seu personagem</h2>
          <p className="mt-1 text-sm text-graphite-500">Ele ganha luz conforme você domina os assuntos de cada área do ENEM.</p>
        </div>
        <Link to="/app/minha-lumina#personagem" className="rounded-full border border-surface-line px-4 py-2.5 text-xs font-semibold text-graphite hover:border-primary">Escolher</Link>
      </Card>
    </section>
  );
  if (!mastery) return (
    <section className="mt-6" aria-label="Seu personagem">
      <Card className="flex items-center gap-4 bg-white">
        <Companion kind={companion.kind} name={companion.name} className="h-24 w-24 shrink-0" />
        <p role="status" className="text-sm text-graphite-500">{loading ? `Carregando a luz de ${companion.name}…` : `Não foi possível carregar o seu domínio agora, então a luz de ${companion.name} não aparece.`}</p>
      </Card>
    </section>
  );
  const light = companionLight(mastery);
  return (
    <section className="mt-6" aria-label="Seu personagem">
      <Card className="flex flex-col items-center gap-6 bg-white sm:flex-row">
        <Companion kind={companion.kind} name={companion.name} light={light} className="h-40 w-40 shrink-0" />
        <div className="w-full min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-graphite">{companion.name} <span className="text-sm font-medium text-graphite-500">· fase {STAGE_LABEL[light.stage]}</span></h2>
            <Link to="/app/dominio" className="text-xs font-semibold text-primary-700 hover:text-graphite">Ver mapa de domínio</Link>
          </div>
          <div role="progressbar" aria-label="Progresso para a próxima fase" aria-valuemin={0} aria-valuemax={100} aria-valuenow={light.progress} className="mt-3 h-2 overflow-hidden rounded-full bg-surface-card">
            <div className="h-full rounded-full bg-primary" style={{ width: `${light.progress}%` }} />
          </div>
          <p className="mt-2 text-xs text-graphite-500">
            {light.missing === null
              ? 'Última fase. Continue revisando para manter a luz acesa.'
              : `${light.missing === 1 ? 'Falta 1 ponto' : `Faltam ${light.missing} pontos`} de luz para a próxima fase. Assunto dominado vale 2; em prática, 1.`}
          </p>
          <ul className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {COMPANION_AREAS.map(({ area, label, color }) => (
              <li key={area} className="rounded-xl bg-surface-card p-3">
                <p className="flex items-center gap-2 text-xs font-semibold text-graphite"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color, opacity: light.areas[area].level ? 1 : 0.3 }} />{label}</p>
                <p className="mt-1 text-xs text-graphite-500">{light.areas[area].points ? `Luz ${light.areas[area].level} de 4` : 'Ainda apagada'}</p>
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </section>
  );
}
