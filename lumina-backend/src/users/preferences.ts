/**
 * "Minha LUMINA": o que cada pessoa pode personalizar. As mesmas listas estão
 * no app (lumina-app/src/lib/preferences.ts); mude nos dois lugares.
 */
export const THEMES = ['LIGHT', 'DARK', 'SYSTEM'] as const;
export const ACCENTS = ['AMARELO', 'AZUL', 'VERDE', 'LILAS', 'ROSA', 'CORAL'] as const;
export const TEXT_SIZES = ['NORMAL', 'GRANDE', 'MAIOR'] as const;
export const DASHBOARD_BLOCKS = ['RESUMO', 'HOJE', 'PERSONAGEM', 'MATERIAS', 'RESULTADOS', 'ASSUNTOS', 'HISTORICO', 'RECENTES'] as const;
export const COMPANIONS = ['VAGALUME', 'COMETA', 'LUA', 'FAROL'] as const;

export const MAX_FAVORITES = 8;
export const MAX_COMPANION_NAME = 20;

export interface UserPreferences {
  theme?: (typeof THEMES)[number];
  accent?: (typeof ACCENTS)[number];
  textSize?: (typeof TEXT_SIZES)[number];
  /** Caminhos do menu (/app/...), na ordem escolhida. */
  favorites?: string[];
  blockOrder?: (typeof DASHBOARD_BLOCKS)[number][];
  hiddenBlocks?: (typeof DASHBOARD_BLOCKS)[number][];
  companion?: { kind: (typeof COMPANIONS)[number]; name: string };
}

export const PREFERENCE_FIELDS = ['theme', 'accent', 'textSize', 'favorites', 'blockOrder', 'hiddenBlocks', 'companion'] as const satisfies readonly (keyof UserPreferences)[];

/** Só os campos conhecidos e presentes: o que não veio continua como estava. */
export function pickPreferences(input: object): UserPreferences {
  const source = input as Record<string, unknown>;
  const entries = PREFERENCE_FIELDS.filter((key) => source[key] !== undefined && source[key] !== null).map((key) => [key, source[key]]);
  return Object.fromEntries(entries) as UserPreferences;
}
