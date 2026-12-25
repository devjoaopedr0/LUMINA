import { Fragment, useMemo, type ReactNode } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { parseRichText, type Block, type Inline } from '@/lib/rich-text';

/** Desenha a fórmula com o KaTeX; se o LaTeX vier quebrado, mostra o texto cru em vez de falhar. */
function Math({ tex, display }: { tex: string; display: boolean }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', trust: false, maxSize: 20, maxExpand: 200 });
    } catch {
      return null;
    }
  }, [tex, display]);
  if (!html) return <code className="rounded bg-surface-card px-1">{tex}</code>;
  // Saída do KaTeX com trust:false: só marcação de fórmula, sem links nem HTML do texto original.
  return <span className={display ? 'block' : undefined} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Inlines({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => {
        switch (p.kind) {
          case 'text':
            return <Fragment key={i}>{p.text}</Fragment>;
          case 'break':
            return <br key={i} />;
          case 'bold':
            return <strong key={i} className="font-semibold text-graphite"><Inlines parts={p.children} /></strong>;
          case 'italic':
            return <em key={i}><Inlines parts={p.children} /></em>;
          case 'code':
            return <code key={i} className="rounded bg-surface-card px-1 py-0.5 text-[0.9em]">{p.text}</code>;
          case 'math':
            return <Math key={i} tex={p.tex} display={false} />;
        }
      })}
    </>
  );
}

type ImageResolver = (src: string, alt: string) => ReactNode;

function BlockView({ block, resolveImage }: { block: Block; resolveImage?: ImageResolver }) {
  switch (block.kind) {
    case 'image':
      // Sem resolvedor (conversa com a LuminIA), a imagem vira só a descrição.
      return resolveImage ? <figure className="my-1">{resolveImage(block.src, block.alt)}</figure> : <p className="text-graphite-500">[imagem{block.alt ? `: ${block.alt}` : ''}]</p>;
    case 'table':
      return (
        <div className="overflow-x-auto rounded-xl border border-surface-line">
          <table className="min-w-full border-collapse text-sm">
            {block.header ? (
              <thead className="bg-graphite/5">
                <tr>{block.header.map((cell, i) => <th key={i} scope="col" className="border-b border-surface-line px-3 py-2 text-left font-semibold"><Inlines parts={cell} /></th>)}</tr>
              </thead>
            ) : null}
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r} className="even:bg-graphite/[0.02]">{row.map((cell, c) => <td key={c} className="border-b border-surface-line px-3 py-2 align-top"><Inlines parts={cell} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'math':
      return (
        <div className="overflow-x-auto rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-[1.05em]" role="math" aria-label={block.tex}>
          <Math tex={block.tex} display />
        </div>
      );
    case 'heading':
      return <p className="font-bold text-graphite"><Inlines parts={block.children} /></p>;
    case 'paragraph':
      return <p><Inlines parts={block.children} /></p>;
    case 'list':
      return block.ordered ? (
        <ol start={block.start} className="space-y-1.5">
          {block.items.map((item, i) => (
            <li key={i} className="flex gap-2">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/20 text-[11px] font-bold text-primary-700">{block.start + i}</span>
              <span className="min-w-0 flex-1"><Inlines parts={item} /></span>
            </li>
          ))}
        </ol>
      ) : (
        <ul className="list-disc space-y-1 pl-5 marker:text-primary-700">
          {block.items.map((item, i) => <li key={i}><Inlines parts={item} /></li>)}
        </ul>
      );
  }
}

/**
 * Resposta da LuminIA em formato didático: parágrafos, passos numerados,
 * negrito nos termos-chave e fórmulas desenhadas (a principal em destaque).
 */
export function RichMessage({ text }: { text: string }) {
  const blocks = useMemo(() => parseRichText(text), [text]);
  return <RichBlocks blocks={blocks} />;
}

/** Blocos já lidos. O enunciado da questão passa um resolvedor de imagens. */
export function RichBlocks({ blocks, resolveImage }: { blocks: Block[]; resolveImage?: ImageResolver }) {
  return <div className="space-y-2.5">{blocks.map((b, i) => <BlockView key={i} block={b} resolveImage={resolveImage} />)}</div>;
}
