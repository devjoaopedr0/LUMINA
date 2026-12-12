import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, apiSaveWhiteboard, apiWhiteboardFor } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import {
  backupKey,
  sceneForSave,
  sceneSignature,
  type SaveState,
  type VideoMoment,
  type WhiteboardScene,
  type WhiteboardTarget,
} from '@/lib/whiteboards';

const SAVE_DELAY_MS = 1500;

interface Backup { scene: WhiteboardScene; timestamps: VideoMoment[]; savedAt: string }

function readBackup(key: string): Backup | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Backup) : null;
  } catch {
    return null;
  }
}

function writeBackup(key: string, backup: Backup | null) {
  try {
    if (backup) localStorage.setItem(key, JSON.stringify(backup));
    else localStorage.removeItem(key);
  } catch {
    // Armazenamento cheio ou bloqueado: o salvamento no servidor continua.
  }
}

export interface WhiteboardMeta {
  title?: string;
  topicId?: string;
  /** Tentativa feita com o quadro aberto (questão). */
  attemptId?: string;
}

/**
 * Carrega e salva o quadro de uma questão ou videoaula.
 * - Salva sozinho 1,5 s depois da última mudança.
 * - Enquanto o servidor não confirma, uma cópia fica neste aparelho: se a
 *   gravação falhar (sem internet, servidor fora), nada se perde, e a cópia
 *   volta na próxima vez que o quadro abrir; ao voltar a conexão, tenta de novo.
 * - Outra aba gravou antes: estado "conflict", e o aluno escolhe a versão.
 */
export function useWhiteboard(target: WhiteboardTarget, meta: WhiteboardMeta) {
  const key = backupKey(target);
  const [loaded, setLoaded] = useState(false);
  const [initial, setInitial] = useState<WhiteboardScene | null>(null);
  const [timestamps, setTimestampsState] = useState<VideoMoment[]>([]);
  const [state, setState] = useState<SaveState>('idle');
  const [error, setError] = useState('');
  const version = useRef(0);
  const scene = useRef<WhiteboardScene>({ elements: [], appState: {} });
  const moments = useRef<VideoMoment[]>([]);
  const lastSaved = useRef('');
  const dirty = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef<Promise<void> | null>(null);
  const metaRef = useRef(meta);
  metaRef.current = meta;

  const load = useCallback(async () => {
    setLoaded(false);
    setError('');
    try {
      const { note } = await apiWhiteboardFor(getAccessToken() ?? '', target);
      const backup = readBackup(key);
      version.current = note?.version ?? 0;
      const remote = note ? { scene: note.scene, timestamps: note.timestamps ?? [] } : null;
      // Uma cópia local mais nova que a do servidor é trabalho que não chegou lá.
      const useBackup = backup && (!note || new Date(backup.savedAt) > new Date(note.updatedAt));
      const chosen = useBackup ? backup : remote;
      scene.current = chosen?.scene ?? { elements: [], appState: {} };
      moments.current = chosen?.timestamps ?? [];
      lastSaved.current = remote ? sceneSignature(remote.scene) + JSON.stringify(remote.timestamps) : '';
      dirty.current = !!useBackup;
      setInitial(chosen?.scene ?? null);
      setTimestampsState(moments.current);
      setState(useBackup ? 'error' : note ? 'saved' : 'idle');
      if (!useBackup) writeBackup(key, null);
      setLoaded(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível abrir o quadro.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => { void load(); }, [load]);

  const save = useCallback(async (force = false): Promise<void> => {
    if (saving.current) {
      await saving.current;
      if (!dirty.current) return;
    }
    if (!dirty.current && !force) return;
    window.clearTimeout(timer.current);
    const signature = sceneSignature(scene.current) + JSON.stringify(moments.current);
    const run = (async () => {
      setState('saving');
      try {
        const m = metaRef.current;
        const note = await apiSaveWhiteboard(getAccessToken() ?? '', {
          ...target,
          scene: scene.current,
          timestamps: moments.current,
          baseVersion: version.current,
          ...(m.title ? { title: m.title } : {}),
          ...(m.topicId ? { topicId: m.topicId } : {}),
          ...(m.attemptId ? { attemptId: m.attemptId } : {}),
        });
        version.current = note.version;
        lastSaved.current = signature;
        // Mudou de novo enquanto gravava: continua sujo.
        dirty.current = sceneSignature(scene.current) + JSON.stringify(moments.current) !== signature;
        if (!dirty.current) writeBackup(key, null);
        setState(dirty.current ? 'saving' : 'saved');
        setError('');
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setState('conflict');
        } else {
          setState('error');
          setError(e instanceof ApiError && e.status === 400 ? e.message : '');
        }
      }
    })();
    saving.current = run;
    await run;
    saving.current = null;
    if (dirty.current && state !== 'conflict') timer.current = window.setTimeout(() => void save(), SAVE_DELAY_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const markDirty = useCallback(() => {
    dirty.current = true;
    writeBackup(key, { scene: scene.current, timestamps: moments.current, savedAt: new Date().toISOString() });
    setState((s) => (s === 'conflict' ? s : 'saving'));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), SAVE_DELAY_MS);
  }, [key, save]);

  const onChange = useCallback((elements: readonly Record<string, unknown>[], appState: Record<string, unknown>) => {
    const next = sceneForSave(elements, appState);
    const changed = sceneSignature(next) !== sceneSignature(scene.current);
    scene.current = next;
    if (changed) markDirty();
  }, [markDirty]);

  const setTimestamps = useCallback((next: VideoMoment[]) => {
    moments.current = next;
    setTimestampsState(next);
    markDirty();
  }, [markDirty]);

  /** Conflito: fica com a versão do servidor (descarta a deste aparelho). */
  const useRemote = useCallback(async () => {
    writeBackup(key, null);
    dirty.current = false;
    await load();
  }, [key, load]);

  /** Conflito: fica com a deste aparelho, gravando por cima da do servidor. */
  const keepMine = useCallback(async () => {
    try {
      const { note } = await apiWhiteboardFor(getAccessToken() ?? '', target);
      version.current = note?.version ?? 0;
      dirty.current = true;
      await save(true);
    } catch {
      setState('error');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, save]);

  // A tentativa nova liga o quadro a ela (se já há o que guardar).
  useEffect(() => {
    if (meta.attemptId && loaded && (version.current > 0 || scene.current.elements.length)) {
      dirty.current = true;
      void save(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.attemptId]);

  // Voltou a internet: tenta de novo. Fechar a aba: grava o que faltou.
  useEffect(() => {
    const retry = () => { if (dirty.current) void save(); };
    window.addEventListener('online', retry);
    return () => {
      window.removeEventListener('online', retry);
      window.clearTimeout(timer.current);
      if (dirty.current) void save();
    };
  }, [save]);

  return { loaded, initial, timestamps, setTimestamps, onChange, state, error, retry: () => void save(true), useRemote, keepMine, reload: load };
}
