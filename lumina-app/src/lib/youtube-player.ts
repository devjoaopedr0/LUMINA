/**
 * Player do YouTube dentro da Lumina (API de IFrame), para o aluno assistir
 * e anotar no quadro sem sair da aula. Usa o domínio youtube-nocookie.com.
 */
export interface YouTubePlayer {
  getCurrentTime(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  destroy(): void;
}

interface YouTubeNamespace {
  Player: new (element: HTMLElement, options: Record<string, unknown>) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YouTubeNamespace> | null = null;

/** Carrega o script da API uma vez só. */
export function loadYouTubeApi(): Promise<YouTubeNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  loading ??= new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      loading = null;
      reject(new Error('Não foi possível carregar o player do YouTube.'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Cria o player num elemento; quem chama destrói ao sair. */
export async function createYouTubePlayer(element: HTMLElement, videoId: string, startSeconds = 0): Promise<YouTubePlayer> {
  const YT = await loadYouTubeApi();
  return new Promise((resolve) => {
    const player = new YT.Player(element, {
      host: 'https://www.youtube-nocookie.com',
      videoId,
      width: '100%',
      height: '100%',
      playerVars: { rel: 0, modestbranding: 1, playsinline: 1, start: Math.floor(startSeconds) },
      events: { onReady: () => resolve(player) },
    });
  });
}
