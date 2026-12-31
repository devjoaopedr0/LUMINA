/**
 * "Minha LUMINA": aparência, menu, painel e personagem. As mesmas listas estão
 * na API (lumina-backend/src/users/preferences.ts); mude nos dois lugares.
 */
export const THEMES = ['LIGHT', 'DARK', 'SYSTEM'] as const;
export const ACCENTS = ['AMARELO', 'AZUL', 'VERDE', 'LILAS', 'ROSA', 'CORAL'] as const;
export const TEXT_SIZES = ['NORMAL', 'GRANDE', 'MAIOR'] as const;
export const DASHBOARD_BLOCKS = ['RESUMO', 'HOJE', 'PERSONAGEM', 'MATERIAS', 'RESULTADOS', 'ASSUNTOS', 'HISTORICO', 'RECENTES'] as const;
export const COMPANIONS = ['VAGALUME', 'COMETA', 'LUA', 'FAROL'] as const;
export const MAX_FAVORITES = 8;
export const MAX_COMPANION_NAME = 20;

export type Theme = (typeof THEMES)[number];
export type Accent = (typeof ACCENTS)[number];
export type TextSize = (typeof TEXT_SIZES)[number];
export type DashboardBlock = (typeof DASHBOARD_BLOCKS)[number];
export type CompanionKind = (typeof COMPANIONS)[number];

export interface Preferences {
  theme: Theme;
  accent: Accent;
  textSize: TextSize;
  /** Caminhos do menu, na ordem escolhida. */
  favorites: string[];
  /** Sempre com todos os blocos, na ordem de exibição. */
  blockOrder: DashboardBlock[];
  hiddenBlocks: DashboardBlock[];
  /** null = ainda não escolheu. */
  companion: { kind: CompanionKind; name: string } | null;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'LIGHT',
  accent: 'AMARELO',
  textSize: 'NORMAL',
  favorites: [],
  blockOrder: [...DASHBOARD_BLOCKS],
  hiddenBlocks: [],
  companion: null,
};

export const THEME_LABEL: Record<Theme, string> = { LIGHT: 'Claro', DARK: 'Escuro', SYSTEM: 'Automático' };
export const TEXT_SIZE_LABEL: Record<TextSize, string> = { NORMAL: 'Normal', GRANDE: 'Grande', MAIOR: 'Maior' };
/** A cor da amostra é a mesma de `[data-accent]` em index.css. */
export const ACCENT_INFO: Record<Accent, { label: string; color: string }> = {
  AMARELO: { label: 'Amarelo', color: '#ffc107' },
  AZUL: { label: 'Azul', color: '#60a5fa' },
  VERDE: { label: 'Verde', color: '#34d399' },
  LILAS: { label: 'Lilás', color: '#a78bfa' },
  ROSA: { label: 'Rosa', color: '#f472b6' },
  CORAL: { label: 'Coral', color: '#fb923c' },
};
export const BLOCK_INFO: Record<DashboardBlock, { label: string; description: string }> = {
  RESUMO: { label: 'Resumo do dia', description: 'Tarefas, tempo planejado, progresso e sequência' },
  HOJE: { label: 'Plano de hoje', description: 'Tarefas do cronograma e meta em andamento' },
  PERSONAGEM: { label: 'Seu personagem', description: 'A luz de cada área do ENEM' },
  MATERIAS: { label: 'Progresso por matéria', description: 'Acertos por matéria e pontos de atenção' },
  RESULTADOS: { label: 'Resultados e erros', description: 'Notas, próximos simulados e caderno de erros' },
  ASSUNTOS: { label: 'Progresso por assunto', description: 'Assuntos praticados nas questões' },
  HISTORICO: { label: 'Histórico e objetivo', description: 'Minutos de estudo e meta acadêmica' },
  RECENTES: { label: 'Atividades recentes', description: 'Questões, simulados, redações e revisões' },
};

const oneOf = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const known = <T extends string>(options: readonly T[], value: unknown): T[] =>
  Array.isArray(value) ? [...new Set(value)].filter((v): v is T => options.includes(v as T)) : [];

/** Telas que saíram do menu: soltas dos favoritos, para não ocupar um lugar que ninguém vê. */
const REMOVED_PAGES = ['/app/redacoes/modelos'];

/** Lê o que veio da API ou do aparelho; o que faltar ou não existir mais vira padrão. */
export function readPreferences(raw: unknown): Preferences {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const order = known(DASHBOARD_BLOCKS, source.blockOrder);
  const companion = source.companion as { kind?: unknown; name?: unknown } | null | undefined;
  const name = typeof companion?.name === 'string' ? companion.name.trim().slice(0, MAX_COMPANION_NAME) : '';
  return {
    theme: oneOf(THEMES, source.theme, DEFAULT_PREFERENCES.theme),
    accent: oneOf(ACCENTS, source.accent, DEFAULT_PREFERENCES.accent),
    textSize: oneOf(TEXT_SIZES, source.textSize, DEFAULT_PREFERENCES.textSize),
    favorites: Array.isArray(source.favorites)
      ? [...new Set(source.favorites)].filter((v): v is string => typeof v === 'string' && v.startsWith('/app/') && !REMOVED_PAGES.includes(v)).slice(0, MAX_FAVORITES)
      : [],
    // Bloco criado depois da escolha da pessoa entra no fim.
    blockOrder: [...order, ...DASHBOARD_BLOCKS.filter((block) => !order.includes(block))],
    hiddenBlocks: known(DASHBOARD_BLOCKS, source.hiddenBlocks),
    companion: companion && COMPANIONS.includes(companion.kind as CompanionKind) && name ? { kind: companion.kind as CompanionKind, name } : null,
  };
}

/** Fixa ou solta uma tela. Com a lista cheia, devolve a mesma lista. */
export function toggleFavorite(favorites: string[], path: string): string[] {
  if (favorites.includes(path)) return favorites.filter((item) => item !== path);
  return favorites.length >= MAX_FAVORITES ? favorites : [...favorites, path];
}

/** Move um item uma posição; nas pontas não muda nada. */
export function moveItem<T>(list: T[], item: T, step: -1 | 1): T[] {
  const from = list.indexOf(item);
  const to = from + step;
  if (from < 0 || to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export function visibleBlocks(preferences: Preferences): DashboardBlock[] {
  return preferences.blockOrder.filter((block) => !preferences.hiddenBlocks.includes(block));
}

export function isDark(theme: Theme, systemDark: boolean): boolean {
  return theme === 'DARK' || (theme === 'SYSTEM' && systemDark);
}

/** Folhas de impressão ficam sempre claras: a tela mostra o papel. */
export function usesAppearance(path: string): boolean {
  return /^\/app(\/|$)/.test(path) && !/^\/app\/(gabarito-scanner\/imprimir\/|gabarito-inteligente\/[^/]+\/cartao)/.test(path);
}
