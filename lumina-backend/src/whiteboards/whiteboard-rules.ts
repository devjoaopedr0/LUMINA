/**
 * Quadro branco do aluno: regras puras de validação da cena.
 *
 * A cena vem do Excalidraw ({ elements, appState }). Guardamos só o que é
 * desenho: imagens ficam de fora (o quadro não aceita colar imagem) e do
 * appState só o que muda a leitura (fundo, rolagem e zoom). Um limite de
 * tamanho protege o banco e a API.
 */
export const MAX_SCENE_BYTES = 1_500_000;
export const MAX_ELEMENTS = 5_000;
export const MAX_TIMESTAMPS = 200;
export const MAX_LABEL = 160;

const KEPT_APP_STATE = ['viewBackgroundColor', 'scrollX', 'scrollY', 'zoom', 'gridSize'] as const;

export class SceneError extends Error {}

export interface CleanScene {
  elements: Record<string, unknown>[];
  appState: Record<string, unknown>;
}

/** Valida e limpa a cena; lança SceneError com a mensagem para o aluno. */
export function cleanScene(raw: unknown): CleanScene {
  if (!raw || typeof raw !== 'object') throw new SceneError('Quadro inválido.');
  const scene = raw as { elements?: unknown; appState?: unknown };
  if (!Array.isArray(scene.elements)) throw new SceneError('Quadro inválido.');
  const elements = scene.elements
    .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && !Array.isArray(e))
    // Elemento apagado não precisa ser guardado; imagem não é aceita.
    .filter((e) => e.isDeleted !== true && e.type !== 'image');
  if (elements.length > MAX_ELEMENTS) throw new SceneError('O quadro ficou grande demais. Limpe uma parte ou comece outra anotação.');
  const state = (scene.appState && typeof scene.appState === 'object' ? scene.appState : {}) as Record<string, unknown>;
  const appState = Object.fromEntries(KEPT_APP_STATE.filter((k) => k in state).map((k) => [k, state[k]]));
  const clean = { elements, appState };
  if (Buffer.byteLength(JSON.stringify(clean), 'utf8') > MAX_SCENE_BYTES) {
    throw new SceneError('O quadro ficou grande demais. Limpe uma parte ou comece outra anotação.');
  }
  return clean;
}

export interface VideoMoment {
  seconds: number;
  label: string;
}

/** Momentos da aula: números válidos, sem repetidos, em ordem e com rótulo curto. */
export function cleanTimestamps(raw: unknown): VideoMoment[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new SceneError('Momentos da aula inválidos.');
  const seen = new Set<number>();
  const out: VideoMoment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const seconds = Math.floor(Number((item as { seconds?: unknown }).seconds));
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 24 * 3600 || seen.has(seconds)) continue;
    seen.add(seconds);
    const label = String((item as { label?: unknown }).label ?? '').trim().slice(0, MAX_LABEL);
    out.push({ seconds, label });
  }
  if (out.length > MAX_TIMESTAMPS) throw new SceneError(`Use no máximo ${MAX_TIMESTAMPS} momentos por aula.`);
  return out.sort((a, b) => a.seconds - b.seconds);
}

/** "1:05:09", "12:03", "0:07". */
export function formatMoment(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Id de vídeo do YouTube (11 caracteres de [A-Za-z0-9_-]). */
export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
