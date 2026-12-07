import { useEffect, useMemo, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { RichBlocks } from '@/components/RichMessage';
import { apiQuestionAssetUrl, type QuestionAsset } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { parseRichText } from '@/lib/rich-text';

/** Imagem da questão: a rota é autenticada, então vira um endereço local do navegador. */
function AssetImage({ path, alt }: { path: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    apiQuestionAssetUrl(getAccessToken() ?? '', path)
      .then((u) => {
        url = u;
        if (alive) setSrc(u);
        else URL.revokeObjectURL(u);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  if (failed) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-graphite/5 px-2 py-1 text-xs text-graphite-500">
        <ImageOff className="h-3.5 w-3.5" />
        {alt || 'Imagem indisponível'}
      </span>
    );
  }
  if (!src) return <span className="block h-32 w-full animate-pulse rounded-xl bg-graphite/5" aria-label={alt || 'Carregando imagem'} />;
  return <img src={src} alt={alt} className="max-h-[420px] max-w-full rounded-xl border border-surface-line bg-white object-contain" />;
}

/**
 * Enunciado do Banco Multibancas: Markdown com fórmulas, tabelas e imagens
 * (![descrição](asset:ID)). Imagens que a questão tem mas o texto não cita
 * aparecem no fim, para nada ficar escondido.
 */
export function QuestionStem({ questionId, stem, assets = [], className = '' }: { questionId: string; stem: string; assets?: QuestionAsset[]; className?: string }) {
  const blocks = useMemo(() => parseRichText(stem), [stem]);
  const cited = useMemo(() => new Set(blocks.flatMap((b) => (b.kind === 'image' && b.src.startsWith('asset:') ? [b.src.slice(6)] : []))), [blocks]);
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const rest = assets.filter((a) => !cited.has(a.id));
  const resolveImage = (src: string, alt: string) => {
    if (src.startsWith('asset:')) {
      const asset = byId.get(src.slice(6));
      return <AssetImage path={asset?.url ?? `/questions/${questionId}/assets/${src.slice(6)}`} alt={alt || asset?.alt || ''} />;
    }
    return <img src={src} alt={alt} referrerPolicy="no-referrer" className="max-h-[420px] max-w-full rounded-xl border border-surface-line object-contain" />;
  };
  return (
    <div className={`text-[15px] leading-relaxed text-graphite ${className}`}>
      <RichBlocks blocks={blocks} resolveImage={resolveImage} />
      {rest.length ? (
        <div className="mt-3 flex flex-wrap gap-3">
          {rest.map((asset) => (
            <AssetImage key={asset.id} path={asset.url} alt={asset.alt} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
