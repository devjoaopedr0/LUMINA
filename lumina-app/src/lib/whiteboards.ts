/** Quadro branco do aluno (questões e videoaulas): tipos e regras de tela. */
export type WhiteboardKind = 'QUESTION' | 'VIDEO';

export interface VideoMoment {
  seconds: number;
  label: string;
}

export interface WhiteboardScene {
  elements: readonly Record<string, unknown>[];
  appState: Record<string, unknown>;
}

export interface WhiteboardNote {
  id: string;
  kind: WhiteboardKind;
  questionId: string | null;
  attemptId: string | null;
  videoId: string | null;
  title: string;
  topicId: string | null;
  scene: WhiteboardScene;
  timestamps: VideoMoment[];
  version: number;
  updatedAt: string;
}

export interface WhiteboardSummary {
  id: string;
  kind: WhiteboardKind;
  questionId: string | null;
  videoId: string | null;
  title: string;
  topicId: string | null;
  subject: string | null;
  topic: string | null;
  attempt: { id: string; isCorrect: boolean; createdAt: string } | null;
  momentCount: number;
  updatedAt: string;
}

export type WhiteboardTarget = { kind: 'QUESTION'; questionId: string } | { kind: 'VIDEO'; videoId: string };

export type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

/** "1:05:09", "12:03", "0:07". */
export function formatMoment(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Acrescenta (ou renomeia) um momento, sem repetir o segundo, em ordem. */
export function addMoment(list: VideoMoment[], seconds: number, label: string): VideoMoment[] {
  const at = Math.max(0, Math.floor(seconds));
  const rest = list.filter((m) => m.seconds !== at);
  return [...rest, { seconds: at, label: label.trim().slice(0, 160) }].sort((a, b) => a.seconds - b.seconds);
}

/** Chave do rascunho local: guarda o quadro que ainda não chegou ao servidor. */
export function backupKey(target: WhiteboardTarget): string {
  return target.kind === 'QUESTION' ? `lumina:quadro:q:${target.questionId}` : `lumina:quadro:v:${target.videoId}`;
}

/** Só o que o servidor guarda: elementos visíveis, sem imagem, e o fundo/zoom. */
export function sceneForSave(elements: readonly Record<string, unknown>[], appState: Record<string, unknown>): WhiteboardScene {
  return {
    elements: elements.filter((e) => e.isDeleted !== true && e.type !== 'image'),
    appState: Object.fromEntries(['viewBackgroundColor', 'scrollX', 'scrollY', 'zoom', 'gridSize'].filter((k) => k in appState).map((k) => [k, appState[k]])),
  };
}

/** Assinatura barata da cena, para não gravar quando nada mudou (Excalidraw chama onChange ao mover o mouse). */
export function sceneSignature(scene: WhiteboardScene): string {
  return scene.elements.map((e) => `${e.id}:${e.version}`).join('|');
}

export const SAVE_STATE_LABEL: Record<SaveState, string> = {
  idle: 'Sem alterações',
  saving: 'Salvando…',
  saved: 'Salvo',
  error: 'Não foi possível salvar. Suas anotações ficaram guardadas neste aparelho.',
  conflict: 'Este quadro foi alterado em outra aba ou aparelho.',
};

export type NoteFilter = 'ALL' | 'QUESTION' | 'VIDEO';

/** Filtra a lista de anotações, mantendo a ordem (mais recente primeiro). */
export function noteFilters(notes: WhiteboardSummary[], filter: NoteFilter): WhiteboardSummary[] {
  return filter === 'ALL' ? notes : notes.filter((n) => n.kind === filter);
}

/** "Questão respondida (certa) · 12/11/2026" ou "Videoaula · 3 momentos · 12/11/2026". */
export function noteSubtitle(note: WhiteboardSummary): string {
  const date = new Date(note.updatedAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  if (note.kind === 'VIDEO') {
    const moments = note.momentCount === 1 ? '1 momento' : `${note.momentCount} momentos`;
    return `Videoaula · ${moments} · ${date}`;
  }
  const attempt = note.attempt ? `Questão respondida (${note.attempt.isCorrect ? 'certa' : 'errada'})` : 'Questão';
  return `${attempt} · ${date}`;
}
