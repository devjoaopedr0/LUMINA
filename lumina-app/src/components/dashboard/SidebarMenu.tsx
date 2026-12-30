import { useState } from 'react';
import { ChevronDown, Star } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import type { NavItem } from '@/components/dashboard/nav-items';
import { usePreferences } from '@/contexts/PreferencesContext';
import { navSectionTitle, profileNavLabel, type AccountType } from '@/lib/navigation';
import { MAX_FAVORITES, toggleFavorite } from '@/lib/preferences';

/** Ficam sempre à vista, fora das favoritas. */
const FIXED = ['/app', '/app/minha-lumina', '/app/perfil'];

/** Menu lateral. Com favoritas, elas vão para o topo e o resto fica recolhido. */
export function SidebarMenu({ items, accountType, onNavigate }: { items: NavItem[]; accountType: AccountType | undefined; onNavigate: () => void }) {
  const { preferences, update } = usePreferences();
  const [open, setOpen] = useState(false);
  const byPath = new Map(items.map((item) => [item.to, item]));
  const favorites = preferences.favorites.flatMap((path) => byPath.get(path) ?? []);
  const full = preferences.favorites.length >= MAX_FAVORITES;

  const row = ({ to, label, icon: Icon, end }: NavItem) => {
    const pinned = preferences.favorites.includes(to);
    return (
      <div key={to} className="group relative">
        <NavLink to={to} end={end} onClick={onNavigate} className={({ isActive }) => `flex items-center gap-3 rounded-xl py-2.5 pl-3.5 pr-11 text-sm font-medium transition ${isActive ? 'bg-primary text-graphite' : 'text-white/65 hover:bg-white/10 hover:text-white'}`}>
          <Icon className="h-[18px] w-[18px]" /><span>{to === '/app/perfil' ? profileNavLabel(accountType) : label}</span>
        </NavLink>
        {!FIXED.includes(to) && (pinned || !full) ? (
          <button type="button" aria-pressed={pinned} aria-label={`${pinned ? 'Tirar das favoritas' : 'Fixar nas favoritas'}: ${label}`} title={pinned ? 'Tirar das favoritas' : 'Fixar nas favoritas'} onClick={() => update({ favorites: toggleFavorite(preferences.favorites, to) })}
            className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 transition hover:bg-white/10 focus-visible:opacity-100 ${pinned ? 'text-primary' : 'text-white/50 hover:text-white lg:opacity-0 lg:group-hover:opacity-100'}`}>
            <Star className={`h-4 w-4 ${pinned ? 'fill-primary' : ''}`} />
          </button>
        ) : null}
      </div>
    );
  };
  const title = (text: string) => <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">{text}</p>;

  if (!favorites.length) return <>{title(navSectionTitle(accountType))}<div className="mt-3 space-y-1.5">{items.map(row)}</div></>;

  const fixed = (path: string) => { const item = byPath.get(path); return item ? row(item) : null; };
  const others = items.filter((item) => !FIXED.includes(item.to) && !preferences.favorites.includes(item.to));
  return (
    <>
      <div className="space-y-1.5">{fixed('/app')}</div>
      <div className="mt-6">{title('Favoritas')}</div>
      <div className="mt-3 space-y-1.5">{favorites.map(row)}</div>
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="mt-6 flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-white/65 transition hover:bg-white/10 hover:text-white">
        Outras ferramentas ({others.length})<ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? <div className="mt-2 space-y-1.5">{others.map(row)}</div> : null}
      <div className="mt-6 space-y-1.5">{fixed('/app/minha-lumina')}{fixed('/app/perfil')}</div>
    </>
  );
}
