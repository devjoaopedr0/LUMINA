import { useEffect, useMemo, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { RichBlocks } from '@/components/RichMessage';
import { apiQuestionAssetUrl, type QuestionAsset } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { parseRichText } from '@/lib/rich-text';
import { tidyStem } from '@/lib/question-text';

/** Imagem da questão: a rota é autenticada, então vira um endereço local do navegador. */
export function AssetImage({ path, alt, className = 'max-h-[420px]' }: { path: string; alt: string; className?: string }) {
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
  return <img src={src} alt={alt} className={`${className} max-w-full rounded-xl border border-surface-line bg-white object-contain`} />;
}

/** Alternativa com Markdown: imagem (alternativa em gráfico), fórmula ou negrito. */
const RICH_ALTERNATIVE = /!\[|\$|\*\*|`|(?<!\w)_\S/;

/**
 * Texto de uma alternativa. Texto simples continua simples; alternativa em
 * imagem (`![…](asset:ID)`) ou com fórmula é desenhada como o enunciado.
 */
export function AlternativeText({ questionId, text, className = 'text-sm leading-relaxed' }: { questionId: string; text: string; className?: string }) {
  const blocks = useMemo(() => (RICH_ALTERNATIVE.test(text) ? parseRichText(text, { lineBreaks: true }) : null), [text]);
  if (!blocks) return <span className={className}>{text}</span>;
  const resolveImage = (src: string, alt: string) =>
    src.startsWith('asset:') ? (
      <AssetImage path={`/questions/${questionId}/assets/${src.slice(6)}`} alt={alt} className="max-h-[260px]" />
    ) : (
      <img src={src} alt={alt} referrerPolicy="no-referrer" className="max-h-[260px] max-w-full rounded-xl border border-surface-line object-contain" />
    );
  return (
    <span className={`block min-w-0 flex-1 ${className}`}>
      <RichBlocks blocks={blocks} resolveImage={resolveImage} />
    </span>
  );
}

/** Resposta esperada, critérios e comentário: o mesmo Markdown do enunciado (fórmula, tabela, imagem). */
export function AnswerText({ questionId, text, className = '' }: { questionId: string; text: string; className?: string }) {
  const blocks = useMemo(() => parseRichText(text, { lineBreaks: true }), [text]);
  const resolveImage = (src: string, alt: string) =>
    src.startsWith('asset:') ? (
      <AssetImage path={`/questions/${questionId}/assets/${src.slice(6)}`} alt={alt} />
    ) : (
      <img src={src} alt={alt} referrerPolicy="no-referrer" className="max-h-[420px] max-w-full rounded-xl border border-surface-line object-contain" />
    );
  return (
    <div className={`leading-relaxed ${className}`}>
      <RichBlocks blocks={blocks} resolveImage={resolveImage} />
    </div>
  );
}

/** Texto-base da questão-mãe, quando o subitem aparece sozinho (caderno de erros, revisão). */
export function ParentStem({ question }: { question: { partLabel?: string | null; parent?: { id: string; stem: string; assets: QuestionAsset[] } | null } }) {
  if (!question.parent) return null;
  return (
    <div className="mb-4 border-b border-surface-line pb-4">
      <QuestionStem className="text-sm" questionId={question.parent.id} stem={question.parent.stem} assets={question.parent.assets} />
      {question.partLabel ? <p className="mt-4 text-xs font-bold uppercase tracking-wide text-graphite-500">Item {question.partLabel}</p> : null}
    </div>
  );
}

/** Ids das imagens citadas num texto (`asset:ID`). */
function citedAssets(texts: string[]): Set<string> {
  return new Set(texts.flatMap((t) => [...t.matchAll(/asset:([0-9a-f-]{36})/gi)].map((m) => m[1])));
}

/**
 * Enunciado do Banco Multibancas: Markdown com fórmulas, tabelas e imagens
 * (![descrição](asset:ID)). Imagens que a questão tem mas o texto não cita
 * aparecem no fim, para nada ficar escondido.
 */
export function QuestionStem({
  questionId,
  stem,
  assets = [],
  alternatives = [],
  className = '',
}: {
  questionId: string;
  stem: string;
  assets?: QuestionAsset[];
  /** Textos das alternativas: a imagem citada numa alternativa não se repete no fim do enunciado. */
  alternatives?: { text: string }[];
  className?: string;
}) {
  // As questões antigas vieram do PDF em bloco único: arruma só na exibição.
  const blocks = useMemo(() => parseRichText(tidyStem(stem), { lineBreaks: true }), [stem]);
  const altKey = alternatives.map((a) => a.text).join('\u0000');
  const cited = useMemo(
    () => new Set([...blocks.flatMap((b) => (b.kind === 'image' && b.src.startsWith('asset:') ? [b.src.slice(6)] : [])), ...citedAssets(altKey.split('\u0000'))]),
    [blocks, altKey],
  );
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const pages = assets.filter((a) => a.kind === 'ORIGINAL_PAGE');
  const rest = assets.filter((a) => a.kind !== 'ORIGINAL_PAGE' && !cited.has(a.id));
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
      {pages.length ? (
        <details className="mt-3 rounded-xl border border-surface-line bg-white/60 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium text-graphite-600">Foto original ({pages.length === 1 ? '1 página' : `${pages.length} páginas`})</summary>
          <div className="mt-2 flex flex-col gap-3">
            {pages.map((asset, i) => (
              <AssetImage key={asset.id} path={asset.url} alt={asset.alt || `Página ${i + 1} da foto original`} className="max-h-[720px]" />
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
