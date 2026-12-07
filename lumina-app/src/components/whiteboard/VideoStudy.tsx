import { useEffect, useRef, useState } from 'react';
import { Bookmark, ExternalLink, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { addMoment, formatMoment, type VideoMoment } from '@/lib/whiteboards';
import { createYouTubePlayer, type YouTubePlayer } from '@/lib/youtube-player';
import { WhiteboardPanel } from './WhiteboardPanel';

export interface VideoStudyProps {
  videoId: string;
  title: string;
  topicId?: string;
  onClose: () => void;
}

/** Lista de momentos marcados: clicar leva o vídeo até ali. */
function Moments({ moments, onSeek, onChange }: { moments: VideoMoment[]; onSeek: (s: number) => void; onChange: (next: VideoMoment[]) => void }) {
  if (!moments.length) return <p className="text-xs text-graphite-500">Nenhum momento marcado. Use "Marcar momento" para ligar uma anotação a um trecho da aula.</p>;
  return (
    <ol className="max-h-40 space-y-1 overflow-y-auto text-sm" aria-label="Momentos marcados">
      {moments.map((m) => (
        <li key={m.seconds} className="flex items-center gap-2">
          <button type="button" onClick={() => onSeek(m.seconds)} className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-xs font-semibold text-primary-700 hover:bg-primary/20">
            {formatMoment(m.seconds)}
          </button>
          <span className="flex-1 truncate">{m.label || 'Sem descrição'}</span>
          <button type="button" onClick={() => onChange(moments.filter((x) => x.seconds !== m.seconds))} className="rounded p-1 text-graphite-400 hover:text-red-700" aria-label={`Apagar o momento ${formatMoment(m.seconds)}`}>
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </li>
      ))}
    </ol>
  );
}

/**
 * Videoaula com o quadro ao lado: o aluno assiste sem sair da Lumina, anota
 * explicações e fórmulas e marca o momento da aula de cada anotação.
 */
export function VideoStudy({ videoId, title, topicId, onClose }: VideoStudyProps) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  const [playerError, setPlayerError] = useState('');
  const [label, setLabel] = useState('');

  useEffect(() => {
    let alive = true;
    // Cada player numa caixa própria, removida ao sair: ao destruir o player,
    // o YouTube devolve um <div> vazio no lugar do iframe, e esse <div> não
    // pode ficar ocupando a área do vídeo (no StrictMode o efeito roda duas vezes).
    const box = document.createElement('div');
    box.className = 'h-full w-full';
    const element = document.createElement('div');
    box.appendChild(element);
    host.current?.appendChild(box);
    createYouTubePlayer(element, videoId)
      .then((p) => { if (alive) player.current = p; else p.destroy(); })
      .catch((e: Error) => alive && setPlayerError(e.message));
    return () => {
      alive = false;
      player.current?.destroy();
      player.current = null;
      box.remove();
    };
  }, [videoId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const seek = (seconds: number) => {
    player.current?.seekTo(seconds, true);
    player.current?.playVideo();
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={`Videoaula: ${title}`} className="fixed inset-0 z-50 overflow-y-auto bg-surface-card p-3 sm:p-5">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary-700">Videoaula com quadro</p>
            <h2 className="truncate text-lg font-bold">{title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a href={`https://www.youtube.com/watch?v=${videoId}`} target="_blank" rel="noopener noreferrer" className="hidden items-center gap-1 text-xs font-semibold text-graphite-500 underline sm:inline-flex">
              Abrir no YouTube<ExternalLink className="h-3 w-3" />
            </a>
            <button type="button" onClick={onClose} className="rounded-full bg-white p-2 shadow-sm hover:bg-surface-line" aria-label="Fechar a videoaula"><X className="h-4 w-4" /></button>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <div ref={host} className="aspect-video w-full overflow-hidden rounded-xl bg-black [&_iframe]:h-full [&_iframe]:w-full" />
            {playerError ? <p role="alert" className="mt-2 text-sm text-red-700">{playerError}</p> : null}
          </div>
          <WhiteboardPanel target={{ kind: 'VIDEO', videoId }} meta={{ title, topicId }} height="min(62vh, 640px)">
            {(board) => (
              <div className="rounded-xl border border-surface-line bg-white p-3">
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const at = player.current?.getCurrentTime() ?? 0;
                    board.setTimestamps(addMoment(board.timestamps, at, label));
                    setLabel('');
                  }}
                >
                  <label className="sr-only" htmlFor="moment-label">Descrição do momento</label>
                  <input id="moment-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={160} placeholder="O que acontece neste trecho (opcional)" className="min-w-0 flex-1 rounded-lg border border-surface-line px-3 py-1.5 text-sm" />
                  <Button type="submit" size="sm" disabled={!!playerError}><Bookmark className="h-4 w-4" />Marcar momento</Button>
                </form>
                <div className="mt-2"><Moments moments={board.timestamps} onSeek={seek} onChange={board.setTimestamps} /></div>
              </div>
            )}
          </WhiteboardPanel>
        </div>
      </div>
    </div>
  );
}
