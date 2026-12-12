/**
 * Recorte automático das figuras da importação de provas
 * (docs/IMPORTACAO_PROVAS.md). A caixa que a LuminIA sugere é aproximada:
 * costuma pegar uma linha do enunciado ou cortar a ponta do gráfico. Aqui ela
 * é ajustada pela tinta da página: a figura é o bloco (ou blocos) separado por
 * faixas brancas que cai dentro da caixa. As linhas do texto que a questão já
 * transcreveu (posições vindas do PDF) contam como branco, para não entrarem
 * no recorte. Quando o ajuste não fica claro, a figura fica para a equipe.
 *
 * Sem DOM: recebe a página em RGBA e devolve frações da página.
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Raster {
  width: number;
  height: number;
  /** RGBA, 4 bytes por pixel. */
  data: Uint8ClampedArray;
}

export interface AutoCrop {
  box: Box;
  /** Seguro para recortar sem ninguém olhar. */
  confident: boolean;
  reason?: string;
}

/** Abaixo disto o pixel é tinta (0–255). */
const INK = 200;
/** Quanto procurar além da caixa da IA (fração da página). */
const SEARCH_Y = 0.08;
const SEARCH_X = 0.05;
/** Faixa branca que separa blocos: maior que o espaço entre linhas de um parágrafo. */
const BLOCK_GAP = 0.009;
/** Faixa branca vertical que separa colunas. */
const GUTTER = 0.02;
const PAD = 0.006;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function inkMap(img: Raster): Uint8Array {
  const { width, height, data } = img;
  const ink = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < ink.length; i++, p += 4) {
    ink[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2] < INK ? 1 : 0;
  }
  return ink;
}

function applyMask(ink: Uint8Array, width: number, height: number, mask: Box[]): void {
  for (const m of mask) {
    const x0 = clamp(Math.floor(m.x * width), 0, width);
    const x1 = clamp(Math.ceil((m.x + m.width) * width), 0, width);
    const y0 = clamp(Math.floor(m.y * height), 0, height);
    const y1 = clamp(Math.ceil((m.y + m.height) * height), 0, height);
    for (let y = y0; y < y1; y++) ink.fill(0, y * width + x0, y * width + x1);
  }
}

/** Trechos com tinta, separados por pelo menos `gap` posições vazias. */
export function runs(profile: ArrayLike<number>, gap: number, min = 1): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  let last = -1;
  for (let i = 0; i < profile.length; i++) {
    if (profile[i] < min) continue;
    if (start < 0) start = i;
    else if (i - last > gap) {
      out.push([start, last + 1]);
      start = i;
    }
    last = i;
  }
  if (start >= 0) out.push([start, last + 1]);
  return out;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

export function iou(a: Box, b: Box): number {
  const inter = overlap(a.x, a.x + a.width, b.x, b.x + b.width) * overlap(a.y, a.y + a.height, b.y, b.y + b.height);
  const union = a.width * a.height + b.width * b.height - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Ajusta a caixa sugerida à figura de verdade.
 * `textLines`: linhas de texto da página que já estão na questão (não entram).
 */
export function refineFigureBox(img: Raster, suggested: Box, textLines: Box[] = [], opts: { strict?: boolean; others?: Box[] } = {}): AutoCrop {
  const { width: W, height: H } = img;
  const ink = inkMap(img);
  const sx0 = Math.floor(clamp(suggested.x, 0, 1) * W);
  const sx1 = Math.ceil(clamp(suggested.x + suggested.width, 0, 1) * W);
  const sy0 = Math.floor(clamp(suggested.y, 0, 1) * H);
  const sy1 = Math.ceil(clamp(suggested.y + suggested.height, 0, 1) * H);
  if (sx1 - sx0 < 4 || sy1 - sy0 < 4) return { box: suggested, confident: false, reason: 'caixa vazia' };

  const y0 = Math.floor(clamp(suggested.y - SEARCH_Y, 0, 1) * H);
  const y1 = Math.ceil(clamp(suggested.y + suggested.height + SEARCH_Y, 0, 1) * H);

  // Limites laterais: até SEARCH_X além da caixa, parando na divisa entre colunas.
  let x0 = Math.floor(clamp(suggested.x - SEARCH_X, 0, 1) * W);
  let x1 = Math.ceil(clamp(suggested.x + suggested.width + SEARCH_X, 0, 1) * W);
  // Fio vertical que atravessa toda a área (divisa das colunas da página) não é figura:
  // sem isto, ele "liga" o texto à figura em todas as linhas. Medido antes das
  // máscaras, que podem cobrir pedaços dele.
  const tall = new Uint32Array(W);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) tall[x] += ink[y * W + x];
  for (let x = x0; x < x1; x++) {
    if (tall[x] >= 0.8 * (y1 - y0)) for (let y = y0; y < y1; y++) ink[y * W + x] = 0;
  }
  applyMask(ink, W, H, textLines);
  const cols = new Uint32Array(W);
  for (let y = sy0; y < sy1; y++) for (let x = x0; x < x1; x++) cols[x] += ink[y * W + x];
  const gutter = Math.round(GUTTER * W);
  const colMin = Math.max(1, Math.round((sy1 - sy0) * 0.002));
  for (let x = sx0, blank = 0; x >= x0; x--) {
    blank = cols[x] < colMin ? blank + 1 : 0;
    if (blank >= gutter) { x0 = x + gutter; break; }
  }
  for (let x = sx1 - 1, blank = 0; x < x1; x++) {
    blank = cols[x] < colMin ? blank + 1 : 0;
    if (blank >= gutter) { x1 = x - gutter + 1; break; }
  }
  if (x1 - x0 < 4) return { box: suggested, confident: false, reason: 'sem área' };

  // Blocos na vertical.
  const rows = new Uint32Array(y1 - y0);
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0; x < x1; x++) n += ink[y * W + x];
    rows[y - y0] = n;
  }
  const rowMin = Math.max(1, Math.round((x1 - x0) * 0.003));
  const blocks = runs(rows, Math.round(BLOCK_GAP * H), rowMin).map(([a, b]) => [a + y0, b + y0] as [number, number]);
  // Fica o bloco que está, na maior parte, dentro da caixa sugerida.
  const chosen = blocks.filter(([a, b]) => overlap(a, b, sy0, sy1) >= 0.5 * (b - a));
  if (!chosen.length) return { box: suggested, confident: false, reason: 'nenhum bloco dentro da caixa' };
  // Pedaço pequeno e afastado na ponta (linha de texto que a caixa pegou) sai.
  const far = 0.03 * H;
  const small = 0.016 * H;
  while (chosen.length > 1 && chosen[0][1] - chosen[0][0] < small && chosen[1][0] - chosen[0][1] > far) chosen.shift();
  while (chosen.length > 1 && chosen[chosen.length - 1][1] - chosen[chosen.length - 1][0] < small && chosen[chosen.length - 1][0] - chosen[chosen.length - 2][1] > far) chosen.pop();
  // Parte principal, antes de crescer: ela é que diz se o ajuste é confiável.
  const coreRatio = (chosen[chosen.length - 1][1] - chosen[0][0]) / (sy1 - sy0);
  // Com o texto transcrito já apagado, a tinta colada logo acima ou abaixo é da
  // figura (legenda das cores, rótulo do eixo) mesmo fora da caixa da IA.
  // Para na caixa de outra figura da página e não passa de 2,3× a altura sugerida.
  if (textLines.length) {
    const near = 0.022 * H;
    const limit = 2.3 * (sy1 - sy0);
    const others = (opts.others ?? []).filter((o) => overlap(o.x * W, (o.x + o.width) * W, x0, x1) > 0);
    const free = ([a, b]: [number, number]) => !others.some((o) => overlap(a, b, o.y * H, (o.y + o.height) * H) >= 0.5 * (b - a));
    const fits = (a: number, b: number) => b - a <= limit;
    let i = blocks.indexOf(chosen[0]);
    while (i > 0 && chosen[0][0] - blocks[i - 1][1] < near && free(blocks[i - 1]) && fits(blocks[i - 1][0], chosen[chosen.length - 1][1])) chosen.unshift(blocks[--i]);
    let j = blocks.indexOf(chosen[chosen.length - 1]);
    while (j < blocks.length - 1 && blocks[j + 1][0] - chosen[chosen.length - 1][1] < near && free(blocks[j + 1]) && fits(chosen[0][0], blocks[j + 1][1])) chosen.push(blocks[++j]);
  }
  const top = chosen[0][0];
  const bottom = chosen[chosen.length - 1][1];

  // Largura de verdade: tinta só nas linhas escolhidas.
  let left = x1;
  let right = x0;
  for (let y = top; y < bottom; y++) {
    for (let x = x0; x < x1; x++) {
      if (ink[y * W + x]) {
        if (x < left) left = x;
        if (x >= right) right = x + 1;
      }
    }
  }
  if (right <= left) return { box: suggested, confident: false, reason: 'sem tinta' };

  const box: Box = {
    x: clamp(left / W - PAD, 0, 1),
    y: clamp(top / H - PAD, 0, 1),
    width: 0,
    height: 0,
  };
  box.width = clamp(right / W + PAD, 0, 1) - box.x;
  box.height = clamp(bottom / H + PAD, 0, 1) - box.y;

  // Mudou demais em relação ao que a IA viu: melhor alguém olhar.
  const ratio = box.height / suggested.height;
  const match = iou(box, suggested);
  const tiny = box.width * W < 24 || box.height * H < 24;
  // Alternativa em imagem: as caixas vêm em grade e uma pega a vizinha; só com ajuste justo.
  // O que cresceu além da caixa (com o texto do PDF apagado) é da figura: aceita até 2,4×,
  // desde que a parte principal já estivesse dentro do limite normal.
  const [lo, hi, minMatch] = opts.strict ? [0.6, 1.4, 0.5] : [0.45, 1.9, 0.35];
  const grown = textLines.length && !opts.strict ? 2.4 : hi;
  const confident = !tiny && coreRatio > lo && coreRatio < hi && ratio < grown && match >= (ratio > hi ? 0.3 : minMatch);
  return { box, confident, reason: confident ? undefined : `ajuste incerto (altura ${Math.round(ratio * 100)}%, sobreposição ${Math.round(match * 100)}%)` };
}

/** Texto comparável: sem acento, minúsculo, só letras e números. */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export interface TextItem {
  text: string;
  box: Box;
}

/**
 * Junta os trechos do PDF em linhas: há PDFs que guardam cada palavra
 * separada (texto justificado). Só junta o que está na mesma altura e perto
 * na horizontal, para não emendar as duas colunas.
 */
export function textLinesOf(items: TextItem[]): TextItem[] {
  const sorted = [...items].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const lines: TextItem[] = [];
  for (const item of sorted) {
    const line = lines.find((l) => {
      const sameRow = Math.abs(l.box.y - item.box.y) < Math.min(l.box.height, item.box.height) * 0.5;
      const gap = item.box.x - (l.box.x + l.box.width);
      return sameRow && gap > -0.01 && gap < 0.03;
    });
    if (!line) {
      lines.push({ text: item.text, box: { ...item.box } });
      continue;
    }
    const right = Math.max(line.box.x + line.box.width, item.box.x + item.box.width);
    const bottom = Math.max(line.box.y + line.box.height, item.box.y + item.box.height);
    line.text = `${line.text} ${item.text}`;
    line.box.y = Math.min(line.box.y, item.box.y);
    line.box.width = right - line.box.x;
    line.box.height = bottom - line.box.y;
  }
  return lines;
}

/**
 * Linhas da página cujo texto a questão já transcreveu: enunciado, textos de
 * apoio e alternativas não podem entrar no recorte. Conta palavras (quase
 * todas precisam estar na questão), por causa da hifenização no fim da linha.
 * Rótulos curtos (eixos, legendas) ficam de fora, porque são parte da figura.
 * O número da questão também sai.
 */
export function transcribedLines(items: TextItem[], questionText: string, numbers: number[] = []): Box[] {
  const known = new Set(plain(questionText).split(' ').filter((w) => w.length >= 2));
  const labels = new Set(numbers.flatMap((n) => [String(n), String(n).padStart(2, '0')]));
  const out: Box[] = [];
  const masked: Box[] = [];
  const short: Box[] = [];
  // Folga para acentos e pernas das letras, que passam da caixa da linha.
  const padded = (b: Box): Box => ({ x: b.x - 0.006, y: b.y - b.height * 0.3, width: b.width + 0.012, height: b.height * 1.6 });
  for (const line of textLinesOf(items)) {
    const t = plain(line.text);
    const b = line.box;
    if (/^[a-e]$/.test(t)) {
      // Letra da alternativa: "(A)", "B)".
      out.push(padded(b));
      continue;
    }
    if (labels.has(t.replace(/\s+/g, ''))) {
      // O número vem num enfeite (chaves, faixa pontilhada pela coluna): sai a faixa toda.
      out.push({ x: b.x - 0.03, y: b.y - 0.012, width: 0.45, height: b.height + 0.02 });
      continue;
    }
    const words = t.split(' ').filter((w) => w.length >= 2);
    const hits = words.filter((w) => known.has(w)).length;
    if (words.length >= 3 && hits / words.length >= 0.8) {
      masked.push(b);
      out.push(padded(b));
    } else if (words.length && hits === words.length) {
      short.push(b);
    }
  }
  // Linha curta ("possível concluir:") que fecha ou abre um parágrafo já transcrito.
  for (const b of short) {
    const neighbour = masked.some((m) => Math.abs(m.x - b.x) < 0.03 && Math.abs(m.y - b.y) < Math.max(m.height, b.height) * 1.8);
    if (neighbour) out.push(padded(b));
  }
  return out;
}

/** Caixa (frações) → retângulo em pixels para recortar. */
export function boxToPixels(box: Box, width: number, height: number) {
  const x = Math.round(box.x * width);
  const y = Math.round(box.y * height);
  return { x, y, width: Math.max(1, Math.round((box.x + box.width) * width) - x), height: Math.max(1, Math.round((box.y + box.height) * height) - y) };
}

/** Recorte simples (sem perspectiva): a página do PDF já vem reta. */
export function cropRaster(img: Raster, box: Box): Raster {
  const r = boxToPixels(box, img.width, img.height);
  const data = new Uint8ClampedArray(r.width * r.height * 4);
  for (let y = 0; y < r.height; y++) {
    const from = ((r.y + y) * img.width + r.x) * 4;
    data.set(img.data.subarray(from, from + r.width * 4), y * r.width * 4);
  }
  return { width: r.width, height: r.height, data };
}
