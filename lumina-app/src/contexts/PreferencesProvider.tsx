import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { apiGetPreferences, apiUpdatePreferences } from '@/lib/api';
import { applyAppearance, rememberAppearance, systemDarkQuery } from '@/lib/appearance';
import { getAccessToken } from '@/lib/auth';
import { DEFAULT_PREFERENCES, readPreferences, type Preferences } from '@/lib/preferences';
import { PreferencesContext, type SaveState } from './PreferencesContext';

type Patch = Partial<Preferences>;
/** `pending`: mudanças que ainda não chegaram à conta. */
interface Stored { preferences: Preferences; pending: Patch }
/** O que está na tela e de quem é: troca de conta não mistura preferências. */
interface Current extends Stored { userId: string | null }

const key = (userId: string) => `lumina:preferencias:${userId}`;

function load(userId: string): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(key(userId)) ?? '{}') as Partial<Stored>;
    return { preferences: readPreferences(raw.preferences), pending: raw.pending ?? {} };
  } catch {
    return { preferences: DEFAULT_PREFERENCES, pending: {} };
  }
}

function store({ userId, preferences, pending }: Current) {
  if (!userId) return;
  try { localStorage.setItem(key(userId), JSON.stringify({ preferences, pending })); } catch { /* vale só nesta visita */ }
}

/** A API não recebe null: personagem não escolhido fica de fora. */
function toPayload({ companion, ...rest }: Patch) {
  return companion ? { ...rest, companion } : rest;
}

const SAVE_DELAY = 500;

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const userId = user?.id ?? null;
  const [state, setState] = useState<{ userId: string | null; preferences: Preferences }>({ userId: null, preferences: DEFAULT_PREFERENCES });
  const [saveState, setSaveState] = useState<SaveState>('IDLE');
  const current = useRef<Current>({ userId: null, preferences: DEFAULT_PREFERENCES, pending: {} });
  const timer = useRef<number | undefined>(undefined);
  const preferences = state.userId === userId ? state.preferences : DEFAULT_PREFERENCES;

  const send = useCallback(async (id: string) => {
    const sent = current.current.pending;
    if (!Object.keys(sent).length) return;
    try {
      await apiUpdatePreferences(getAccessToken() ?? '', toPayload(sent));
      if (current.current.userId !== id) return;
      // Só sai da fila o que não mudou de novo enquanto a chamada estava no ar.
      const pending = Object.fromEntries(Object.entries(current.current.pending).filter(([k, v]) => sent[k as keyof Patch] !== v));
      current.current = { ...current.current, pending };
      store(current.current);
      if (!Object.keys(pending).length) setSaveState('ACCOUNT');
    } catch {
      if (current.current.userId === id) setSaveState('DEVICE');
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      current.current = { userId: null, preferences: DEFAULT_PREFERENCES, pending: {} };
      setState({ userId: null, preferences: DEFAULT_PREFERENCES });
      return;
    }
    let active = true;
    current.current = { userId, ...load(userId) };
    setState({ userId, preferences: current.current.preferences });
    setSaveState('IDLE');
    apiGetPreferences(getAccessToken() ?? '')
      .then((remote) => {
        if (!active) return;
        // O que ficou pendente neste aparelho vence o que está na conta.
        const merged = readPreferences({ ...remote, ...current.current.pending });
        current.current = { ...current.current, preferences: merged };
        store(current.current);
        setState({ userId, preferences: merged });
        void send(userId);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      window.clearTimeout(timer.current);
    };
  }, [userId, send]);

  const update = useCallback((patch: Patch) => {
    if (!userId) return;
    current.current = { userId, preferences: { ...current.current.preferences, ...patch }, pending: { ...current.current.pending, ...patch } };
    store(current.current);
    setState({ userId, preferences: current.current.preferences });
    setSaveState('SAVING');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void send(userId), SAVE_DELAY);
  }, [userId, send]);

  const { theme, accent, textSize } = preferences;
  const ready = state.userId === userId;
  useLayoutEffect(() => {
    // Enquanto a sessão carrega, vale a última aparência deste aparelho.
    if (loading || !ready) return;
    const look = { theme, accent, textSize };
    const paint = () => applyAppearance(look, userId ? pathname : '/');
    paint();
    rememberAppearance(userId ? look : null);
    if (theme !== 'SYSTEM') return;
    const query = systemDarkQuery();
    query.addEventListener('change', paint);
    return () => query.removeEventListener('change', paint);
  }, [loading, ready, userId, pathname, theme, accent, textSize]);

  return <PreferencesContext.Provider value={{ preferences, update, saveState }}>{children}</PreferencesContext.Provider>;
}
