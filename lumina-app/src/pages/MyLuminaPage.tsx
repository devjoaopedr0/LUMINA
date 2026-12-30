import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Check, Star } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Companion } from '@/components/companion/Companion';
import { NAV_ITEMS } from '@/components/dashboard/nav-items';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import { usePreferences, type SaveState } from '@/contexts/PreferencesContext';
import { COMPANION_INFO } from '@/lib/companion';
import { audienceOf, cachedHasClasses, isNavItemVisible } from '@/lib/navigation';
import {
  ACCENT_INFO, ACCENTS, BLOCK_INFO, COMPANIONS, DEFAULT_PREFERENCES, MAX_COMPANION_NAME, MAX_FAVORITES, moveItem,
  TEXT_SIZE_LABEL, TEXT_SIZES, THEME_LABEL, THEMES, toggleFavorite, type CompanionKind,
} from '@/lib/preferences';

const SAVE_TEXT: Record<SaveState, string> = {
  IDLE: '',
  SAVING: 'Salvando…',
  ACCOUNT: 'Salvo na sua conta.',
  DEVICE: 'Salvo só neste aparelho. Vamos tentar guardar na conta na próxima vez que você entrar.',
};

function Option({ selected, onSelect, children, label }: { selected: boolean; onSelect: () => void; children: ReactNode; label?: string }) {
  return (
    <button type="button" aria-pressed={selected} aria-label={label} onClick={onSelect}
      className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${selected ? 'border-primary bg-primary/10 text-graphite' : 'border-surface-line bg-white text-graphite-500 hover:border-primary'}`}>
      {children}
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <div role="group" aria-label={title} className="mt-6"><h3 className="text-sm font-semibold text-graphite">{title}</h3><div className="mt-3 flex flex-wrap gap-2">{children}</div></div>;
}

function CompanionPicker() {
  const { preferences: { companion }, update } = usePreferences();
  const [name, setName] = useState(companion?.name ?? '');
  useEffect(() => setName(companion?.name ?? ''), [companion?.name]);
  const trimmed = name.trim();

  function choose(kind: CompanionKind) {
    // Troca o nome só se a pessoa ainda usa o sugerido.
    const suggested = !companion || companion.name === COMPANION_INFO[companion.kind].defaultName;
    update({ companion: { kind, name: suggested ? COMPANION_INFO[kind].defaultName : companion.name } });
  }

  return (
    <Card id="personagem" className="mt-6 scroll-mt-6 bg-white">
      <h2 className="text-lg font-semibold text-graphite">Seu personagem</h2>
      <p className="mt-1 text-sm text-graphite-500">Ele aparece no painel e ganha luz conforme você domina os assuntos. Trocar não apaga nada.</p>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {COMPANIONS.map((kind) => {
          const selected = companion?.kind === kind;
          return (
            <button key={kind} type="button" aria-pressed={selected} aria-label={COMPANION_INFO[kind].label} onClick={() => choose(kind)}
              className={`flex flex-col items-center rounded-2xl border p-4 text-center transition ${selected ? 'border-primary bg-primary/10' : 'border-surface-line bg-white hover:border-primary'}`}>
              <Companion kind={kind} className="h-24 w-24" />
              <span className="mt-2 text-sm font-semibold text-graphite">{COMPANION_INFO[kind].label}</span>
              <span className="mt-1 text-xs text-graphite-500">{COMPANION_INFO[kind].description}</span>
            </button>
          );
        })}
      </div>
      {companion ? (
        <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); if (trimmed) update({ companion: { kind: companion.kind, name: trimmed } }); }}>
          <label className="block w-full sm:w-64"><span className="mb-1.5 block text-sm font-medium text-graphite">Nome do personagem</span><Input value={name} maxLength={MAX_COMPANION_NAME} onChange={(event) => setName(event.target.value)} /></label>
          <Button type="submit" variant="outline" disabled={!trimmed || trimmed === companion.name}>Salvar nome</Button>
        </form>
      ) : null}
    </Card>
  );
}

function DashboardOrder() {
  const { preferences: { blockOrder, hiddenBlocks }, update } = usePreferences();
  return (
    <Card className="mt-6 bg-white">
      <h2 className="text-lg font-semibold text-graphite">Seu painel</h2>
      <p className="mt-1 text-sm text-graphite-500">Escolha o que aparece na visão geral e em que ordem. O próximo passo fica sempre no topo.</p>
      <ol className="mt-5 space-y-2">
        {blockOrder.map((block, index) => {
          const { label, description } = BLOCK_INFO[block];
          const visible = !hiddenBlocks.includes(block);
          return (
            <li key={block} className="flex items-center gap-3 rounded-xl border border-surface-line p-3">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                <input type="checkbox" checked={visible} className="h-4 w-4 shrink-0 accent-primary" onChange={() => update({ hiddenBlocks: visible ? [...hiddenBlocks, block] : hiddenBlocks.filter((item) => item !== block) })} />
                <span className="min-w-0"><span className={`block text-sm font-semibold ${visible ? 'text-graphite' : 'text-graphite-400'}`}>{label}</span><span className="block text-xs text-graphite-500">{description}</span></span>
              </label>
              <button type="button" aria-label={`Subir ${label}`} disabled={index === 0} onClick={() => update({ blockOrder: moveItem(blockOrder, block, -1) })} className="rounded-lg p-2 text-graphite-500 hover:bg-graphite/5 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" aria-label={`Descer ${label}`} disabled={index === blockOrder.length - 1} onClick={() => update({ blockOrder: moveItem(blockOrder, block, 1) })} className="rounded-lg p-2 text-graphite-500 hover:bg-graphite/5 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => update({ blockOrder: DEFAULT_PREFERENCES.blockOrder, hiddenBlocks: [] })} className="mt-4 text-sm font-semibold text-primary-700 hover:text-graphite">Voltar à ordem original</button>
    </Card>
  );
}

function Favorites() {
  const { user } = useAuth();
  const { preferences: { favorites }, update } = usePreferences();
  const context = { accountType: user?.accountType ?? null, hasClasses: cachedHasClasses(user?.id) };
  const items = NAV_ITEMS.filter((item) => !['/app', '/app/minha-lumina', '/app/perfil'].includes(item.to) && isNavItemVisible(item, context));
  const full = favorites.length >= MAX_FAVORITES;
  return (
    <Card className="mt-6 bg-white">
      <h2 className="text-lg font-semibold text-graphite">Seu menu</h2>
      <p className="mt-1 text-sm text-graphite-500">As favoritas ficam no topo do menu e as outras ferramentas, recolhidas logo abaixo. {favorites.length} de {MAX_FAVORITES} escolhidas.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        {items.map(({ to, label }) => {
          const pinned = favorites.includes(to);
          return (
            <button key={to} type="button" aria-pressed={pinned} disabled={!pinned && full} onClick={() => update({ favorites: toggleFavorite(favorites, to) })}
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-sm transition disabled:opacity-40 ${pinned ? 'border-primary bg-primary/10 font-semibold text-graphite' : 'border-surface-line text-graphite-500 hover:border-primary'}`}>
              <Star className={`h-3.5 w-3.5 ${pinned ? 'fill-primary text-primary-700' : ''}`} />{label}
            </button>
          );
        })}
      </div>
    </Card>
  );
}

export function MyLuminaPage() {
  const { user } = useAuth();
  const { hash } = useLocation();
  const { preferences, update, saveState } = usePreferences();
  const student = user ? audienceOf(user.accountType) === 'student' : false;
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash]);

  return (
    <main className="min-h-screen bg-surface-card px-5 pb-28 pt-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link to="/app" className="inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft size={16} />Voltar à visão geral</Link>
        <header className="mt-8">
          <h1 className="text-3xl font-bold">Minha LUMINA</h1>
          <p className="mt-2 text-sm text-graphite-500">Deixe a plataforma do seu jeito. Cada mudança vale na hora.</p>
          <p role="status" className="mt-2 min-h-5 text-sm text-graphite-500">{SAVE_TEXT[saveState]}</p>
        </header>

        <Card className="mt-4 bg-white">
          <h2 className="text-lg font-semibold text-graphite">Aparência</h2>
          <Group title="Tema">
            {THEMES.map((theme) => <Option key={theme} selected={preferences.theme === theme} onSelect={() => update({ theme })}>{THEME_LABEL[theme]}</Option>)}
          </Group>
          {preferences.theme === 'SYSTEM' ? <p className="mt-2 text-xs text-graphite-500">Segue o tema do seu celular ou computador.</p> : null}
          <Group title="Cor de destaque">
            {ACCENTS.map((accent) => (
              <Option key={accent} selected={preferences.accent === accent} onSelect={() => update({ accent })}>
                <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full" style={{ backgroundColor: ACCENT_INFO[accent].color, color: '#1f2937' }}>{preferences.accent === accent ? <Check className="h-3 w-3" /> : null}</span>
                {ACCENT_INFO[accent].label}
              </Option>
            ))}
          </Group>
          <Group title="Tamanho da letra">
            {TEXT_SIZES.map((textSize) => <Option key={textSize} selected={preferences.textSize === textSize} onSelect={() => update({ textSize })}>{TEXT_SIZE_LABEL[textSize]}</Option>)}
          </Group>
        </Card>

        {student ? <CompanionPicker /> : null}
        {student ? <DashboardOrder /> : null}
        <Favorites />
      </div>
    </main>
  );
}
