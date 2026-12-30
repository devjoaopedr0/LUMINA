import { DEFAULT_PREFERENCES, isDark, readPreferences, usesAppearance, type Preferences } from './preferences.ts';

type Look = Pick<Preferences, 'theme' | 'accent' | 'textSize'>;

/** Última aparência usada neste aparelho: evita o clarão branco antes de a conta carregar. */
const LOOK_KEY = 'lumina:aparencia';

export const systemDarkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

function paint(look: Look) {
  const root = document.documentElement;
  root.classList.toggle('dark', isDark(look.theme, systemDarkQuery().matches));
  root.dataset.accent = look.accent;
  root.dataset.textSize = look.textSize;
}

export function applyAppearance(look: Look, path: string) {
  paint(usesAppearance(path) ? look : DEFAULT_PREFERENCES);
}

export function rememberAppearance(look: Look | null) {
  try {
    if (look) localStorage.setItem(LOOK_KEY, JSON.stringify({ theme: look.theme, accent: look.accent, textSize: look.textSize }));
    else localStorage.removeItem(LOOK_KEY);
  } catch { /* sem armazenamento: só não lembra */ }
}

/** Antes do primeiro desenho da tela (main.tsx). */
export function applyRememberedAppearance() {
  try {
    const raw = localStorage.getItem(LOOK_KEY);
    if (raw) applyAppearance(readPreferences(JSON.parse(raw)), window.location.pathname);
  } catch { /* fica o padrão */ }
}

/** O papel é sempre claro: tira o tema escuro só enquanto imprime. */
export function keepPrintLight() {
  let wasDark = false;
  window.addEventListener('beforeprint', () => {
    wasDark = document.documentElement.classList.contains('dark');
    document.documentElement.classList.remove('dark');
  });
  window.addEventListener('afterprint', () => {
    if (wasDark) document.documentElement.classList.add('dark');
  });
}
