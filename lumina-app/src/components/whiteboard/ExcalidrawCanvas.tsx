import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import type { WhiteboardScene } from '@/lib/whiteboards';

declare global {
  interface Window { EXCALIDRAW_ASSET_PATH?: string | string[] }
}

// Fontes servidas pela própria Lumina (vite.config.ts), sem CDN externo.
window.EXCALIDRAW_ASSET_PATH = import.meta.env.DEV ? '/node_modules/@excalidraw/excalidraw/dist/prod/' : '/excalidraw/';

export interface ExcalidrawCanvasProps {
  initial: WhiteboardScene | null;
  readOnly?: boolean;
  onChange: (elements: readonly Record<string, unknown>[], appState: Record<string, unknown>) => void;
}

/**
 * A parte pesada do quadro (Excalidraw), carregada só quando o aluno abre o
 * quadro. Lápis, borracha, cores, espessura, desfazer/refazer, texto, formas,
 * zoom e movimentação vêm da biblioteca; imagem fica desligada (o quadro é
 * para raciocínio, e imagem pesaria no banco).
 */
export default function ExcalidrawCanvas({ initial, readOnly = false, onChange }: ExcalidrawCanvasProps) {
  return (
    <Excalidraw
      langCode="pt-BR"
      viewModeEnabled={readOnly}
      initialData={{
        elements: (initial?.elements ?? []) as never,
        appState: { viewBackgroundColor: '#ffffff', currentItemStrokeWidth: 1, ...(initial?.appState ?? {}), activeTool: undefined } as never,
        scrollToContent: true,
      }}
      UIOptions={{
        tools: { image: false },
        canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false, export: { saveFileToDisk: false }, saveAsImage: true, clearCanvas: true, changeViewBackgroundColor: true },
      }}
      onChange={(elements, appState) => onChange(elements as unknown as readonly Record<string, unknown>[], appState as unknown as Record<string, unknown>)}
    />
  );
}
