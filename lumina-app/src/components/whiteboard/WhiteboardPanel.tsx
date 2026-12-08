import { Suspense, lazy, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { SAVE_STATE_LABEL, type WhiteboardTarget } from '@/lib/whiteboards';
import { useWhiteboard, type WhiteboardMeta } from './useWhiteboard';

const ExcalidrawCanvas = lazy(() => import('./ExcalidrawCanvas'));

export interface WhiteboardPanelProps {
  target: WhiteboardTarget;
  meta: WhiteboardMeta;
  /** Altura da área de desenho (CSS). */
  height?: string;
  /** Conteúdo extra abaixo do quadro (os momentos da videoaula). */
  children?: (board: ReturnType<typeof useWhiteboard>) => ReactNode;
}

/** Quadro branco com salvamento automático e aviso de falha ou conflito. */
export function WhiteboardPanel({ target, meta, height = '60vh', children }: WhiteboardPanelProps) {
  const board = useWhiteboard(target, meta);
  const { state } = board;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 text-xs" aria-live="polite">
        <span className={`inline-flex items-center gap-1 ${state === 'error' || state === 'conflict' ? 'text-red-700' : 'text-graphite-500'}`}>
          {state === 'saving' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
          {state === 'saved' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> : null}
          {state === 'error' || state === 'conflict' ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> : null}
          {board.error || SAVE_STATE_LABEL[state]}
        </span>
        {state === 'error' ? <Button size="sm" variant="outline" onClick={board.retry}><RotateCcw className="h-3.5 w-3.5" />Tentar de novo</Button> : null}
        {state === 'conflict' ? (
          <span className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void board.useRemote()}>Abrir a versão salva</Button>
            <Button size="sm" variant="ghost" onClick={() => void board.keepMine()}>Manter a deste aparelho</Button>
          </span>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-xl border border-surface-line bg-white" style={{ height }}>
        {!board.loaded ? (
          <p role="status" className="flex h-full items-center justify-center gap-2 text-sm text-graphite-500">
            {board.error ? board.error : <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Abrindo o quadro…</>}
          </p>
        ) : (
          <Suspense fallback={<p role="status" className="flex h-full items-center justify-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Carregando o quadro…</p>}>
            <ExcalidrawCanvas initial={board.initial} onChange={board.onChange} />
          </Suspense>
        )}
      </div>
      {board.loaded && children ? children(board) : null}
    </div>
  );
}
