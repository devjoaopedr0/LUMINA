/**
 * Leitura da resposta da LuminIA para exibição didática: Markdown simples e
 * matemática em LaTeX. Função pura (testável sem navegador). O texto da IA
 * nunca vira HTML: só a matemática passa pelo KaTeX, na hora de desenhar.
 *
 * Blocos: fórmula em destaque ($$…$$ ou \[…\]), título curto (#), lista
 * (com "-", "*", "•" ou "1."), tabela (| a | b |), imagem sozinha na linha
 * (![descrição](asset:ID), imagem da questão, ou https), parágrafo.
 * Dentro do texto: **negrito**,
 * *itálico*, `código` e fórmula na linha ($…$ ou \(…\)).
 */
export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'break' }
  | { kind: 'bold'; children: Inline[] }
  | { kind: 'italic'; children: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'math'; tex: string };

export type Block =
  | { kind: 'math'; tex: string }
  | { kind: 'heading'; children: Inline[] }
  | { kind: 'list'; ordered: boolean; start: number; items: Inline[][] }
  | { kind: 'table'; header: Inline[][] | null; rows: Inline[][][] }
  | { kind: 'image'; alt: string; src: string }
  | { kind: 'paragraph'; children: Inline[] };

const IMAGE_LINE = /^!\[([^\]]{0,300})\]\((asset:[0-9a-f-]{36}|figura:\d{1,2}|https:\/\/[^\s)]+)\)$/i;
const TABLE_SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/;

/** "| a | b |" → ["a", "b"]. A barra escapada (\|) fica no texto. */
function tableCells(line: string): string[] {
  const body = line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '');
  return body.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

function tableBlock(lines: string[]): Block {
  const hasHeader = lines.length > 1 && TABLE_SEPARATOR.test(lines[1]);
  const header = hasHeader ? tableCells(lines[0]).map((cell) => parseInline(cell)) : null;
  const rows = (hasHeader ? lines.slice(2) : lines)
    .filter((line) => !TABLE_SEPARATOR.test(line))
    .map((line) => tableCells(line).map((cell) => parseInline(cell)));
  return { kind: 'table', header, rows };
}

const DISPLAY_MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g;

/** Fórmula na linha: $…$ (sem pegar valores como "R$ 5,00 e R$ 6") ou \(…\). */
const INLINE_TOKEN = /\\\(([\s\S]+?)\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)|\*\*(.+?)\*\*|`([^`\n]+)`|(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])|(?<![\w_\\])_(?![\s_])([^_\n]+?)(?<![\s\\])_(?![\w_])/g;

/** Quebra de linha a manter (verso, linha numerada). Caractere que não aparece no texto e não atrapalha o negrito que passa de uma linha. */
const LINE_BREAK = '\u0085';

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  const pushText = (value: string) =>
    value.split(LINE_BREAK).forEach((part, i) => {
      if (i) out.push({ kind: 'break' });
      if (part) out.push({ kind: 'text', text: part });
    });
  let last = 0;
  for (const m of text.matchAll(INLINE_TOKEN)) {
    const at = m.index ?? 0;
    // "R$" seguido de número é dinheiro, não matemática.
    if (m[2] !== undefined && /R$/.test(text.slice(Math.max(0, at - 1), at))) continue;
    if (at > last) pushText(text.slice(last, at));
    if (m[1] !== undefined || m[2] !== undefined) out.push({ kind: 'math', tex: (m[1] ?? m[2]).replaceAll(LINE_BREAK, ' ').trim() });
    else if (m[3] !== undefined) out.push({ kind: 'bold', children: parseInline(m[3]) });
    else if (m[4] !== undefined) out.push({ kind: 'code', text: m[4].replaceAll(LINE_BREAK, ' ') });
    else if (m[5] !== undefined) out.push({ kind: 'italic', children: parseInline(m[5]) });
    // _itálico_ (legendas e "Note e adote" da Fuvest vieram assim).
    else if (m[6] !== undefined) out.push({ kind: 'italic', children: parseInline(m[6]) });
    last = at + m[0].length;
  }
  if (last < text.length) pushText(text.slice(last));
  return out;
}

const LIST_ITEM = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)$/;

function textBlocks(chunk: string, lineBreaks: boolean): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; start: number; items: string[] } | null = null;
  let table: string[] = [];
  const flushTable = () => {
    if (table.length) blocks.push(tableBlock(table));
    table = [];
  };
  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', children: parseInline(paragraph.join(lineBreaks ? LINE_BREAK : ' ')) });
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push({ kind: 'list', ordered: list.ordered, start: list.start, items: list.items.map(parseInline) });
    list = null;
  };

  for (const raw of chunk.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('|')) {
      flushParagraph();
      flushList();
      table.push(line);
      continue;
    }
    flushTable();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const image = IMAGE_LINE.exec(line);
    if (image) {
      flushParagraph();
      flushList();
      blocks.push({ kind: 'image', alt: image[1].trim(), src: image[2] });
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ kind: 'heading', children: parseInline(heading[1]) });
      continue;
    }
    const item = LIST_ITEM.exec(line);
    if (item) {
      flushParagraph();
      const ordered = item[2] !== undefined;
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, start: ordered ? Number(item[2]) : 1, items: [] };
      }
      list.items.push(item[3]);
      continue;
    }
    if (list && /^\s+/.test(raw)) {
      // Linha recuada continua o item anterior; sem recuo, começa um parágrafo.
      list.items[list.items.length - 1] += ` ${line}`;
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushTable();
  flushParagraph();
  flushList();
  return blocks;
}

/**
 * `lineBreaks`: a quebra simples continua quebra (enunciado: versos, linhas
 * numeradas, referência embaixo do texto). Sem ela, vira espaço, como no Markdown.
 */
export function parseRichText(text: string, { lineBreaks = false }: { lineBreaks?: boolean } = {}): Block[] {
  const blocks: Block[] = [];
  let last = 0;
  const source = text.replace(/\r\n?/g, '\n');
  for (const m of source.matchAll(DISPLAY_MATH)) {
    const at = m.index ?? 0;
    blocks.push(...textBlocks(source.slice(last, at), lineBreaks));
    blocks.push({ kind: 'math', tex: (m[1] ?? m[2]).trim() });
    last = at + m[0].length;
  }
  blocks.push(...textBlocks(source.slice(last), lineBreaks));
  return blocks;
}

/** Texto puro da mensagem (para copiar ou ler em voz alta), sem marcação. */
export function plainText(blocks: Block[]): string {
  const inline = (parts: Inline[]): string =>
    parts.map((p) => (p.kind === 'text' || p.kind === 'code' ? p.text : p.kind === 'math' ? p.tex : p.kind === 'break' ? '\n' : inline(p.children))).join('');
  return blocks
    .map((b) => {
      if (b.kind === 'math') return b.tex;
      if (b.kind === 'image') return b.alt ? `[imagem: ${b.alt}]` : '[imagem]';
      if (b.kind === 'table') return [...(b.header ? [b.header] : []), ...b.rows].map((row) => row.map(inline).join(' | ')).join('\n');
      if (b.kind === 'list') return b.items.map((i, k) => `${b.ordered ? `${b.start + k}.` : '-'} ${inline(i)}`).join('\n');
      return inline(b.children);
    })
    .join('\n\n');
}
