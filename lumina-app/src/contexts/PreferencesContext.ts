import { createContext, useContext } from 'react';
import type { Preferences } from '@/lib/preferences';

/** ACCOUNT: na conta. DEVICE: só neste aparelho (a API não respondeu). */
export type SaveState = 'IDLE' | 'SAVING' | 'ACCOUNT' | 'DEVICE';

export interface PreferencesContextValue {
  preferences: Preferences;
  update: (patch: Partial<Preferences>) => void;
  saveState: SaveState;
}

export const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function usePreferences(): PreferencesContextValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences precisa do PreferencesProvider.');
  return value;
}
