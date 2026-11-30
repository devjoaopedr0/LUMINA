import { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { formulaToTex } from '@/lib/formula-math';

function render(text: string): string | null {
  const tex = formulaToTex(text);
  if (!tex) return null;
  try {
    return katex.renderToString(tex, { displayMode: true, throwOnError: true, strict: 'ignore', trust: false, maxSize: 20, maxExpand: 200 });
  } catch {
    return null;
  }
}

/** A fórmula desenhada; se não der para desenhar com segurança, o texto como foi digitado. */
export function FormulaMath({ text, className = '' }: { text: string; className?: string }) {
  const html = useMemo(() => render(text), [text]);
  if (!html) return <code className={`block overflow-x-auto whitespace-pre-wrap font-mono text-sm ${className}`}>{text}</code>;
  // Saída do KaTeX com trust:false: só marcação de fórmula, sem links nem HTML do texto original.
  return <div className={`overflow-x-auto overflow-y-hidden [&_.katex-display]:my-1 ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
