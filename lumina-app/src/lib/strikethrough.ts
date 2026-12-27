import type { RasterImage } from './doc-scanner.ts';

/**
 * Apaga da folha digitalizada as palavras que o aluno riscou.
 *
 * Os modelos de visão leem a palavra por baixo do risco e a devolvem como se
 * fizesse parte do texto, mesmo com instrução para ignorar. Aqui o risco é
 * achado na imagem: um traço horizontal comprido no meio da letra, com tinta
 * saindo por cima e por baixo dele. As linhas da pauta ficam de fora porque
 * atravessam a folha. Sem pauta reconhecida, a imagem volta como veio.
 */

export interface StrikeBox { x0: number; y0: number; x1: number; y1: number }

/**
 * "traco": um traço simples, que é como o Enem manda anular a palavra.
 * "rasura": rabisco, borrão ou mais de um traço por cima dela.
 */
export type StrikeKind = 'traco' | 'rasura';
export interface Strikethrough extends StrikeBox { kind: StrikeKind }

const MIN_PITCH = 12;
/** Comprimento mínimo do risco, em alturas de linha: menor que isso é barra de T, H ou letra emendada. */
const MIN_STRIKE = 1.35;
/** Traço fino precisa ser mais comprido: em "ESSES", as barras do meio se alinham e parecem um risco. */
const MIN_THIN_STRIKE = 1.5;
/** Grossura média (em alturas de linha) a partir da qual o traço curto já conta como risco. */
const THICK = 0.22;
/** Palavra curta ("que", "com"): o risco começa neste comprimento, mas só conta se for rabisco. */
const MIN_SHORT_STRIKE = 0.75;
const MAX_SHORT_STRIKE = 1.6;
/** Rabisco: alturas da palavra com traço contínuo, em grossuras de caneta. Barra de letra cobre uma só. */
const SCRIBBLE = 1.7;
/** Mudanças de altura por pixel: o risco é liso, a letra cursiva emendada sobe e desce. */
const MAX_ROUGHNESS = 0.06;
/** O risco é escuro de ponta a ponta; letras emendadas pelo desfoque da foto têm trechos cinza. */
const DARK_INK = 0.65;
/** Risco mais comprido que isto (fração da folha) é a própria pauta, em papel torto. */
const MAX_STRIKE = 0.3;
/** Fração mínima de linhas com a mesma distância: abaixo disso o papel está curvo e a pauta engana. */
const MIN_REGULAR = 0.6;
/** Altura coberta por riscos, em grossuras de caneta: um traço só fica abaixo disto. */
const MAX_SINGLE_STROKE = 1.2;
/** Palavra escrita por cima da riscada: bloco de tinta (fração da largura) separado do risco por um vão. */
const MIN_WORD_INK = 0.35;
const MAX_GAP_INK = 0.55;

/** Preto e branco pelo limiar de Otsu (1 = tinta); `dark` guarda só a tinta mais escura. */
function inkMasks(img: RasterImage): { mask: Uint8Array; dark: Uint8Array } {
  const n = img.width * img.height;
  const gray = new Uint8Array(n);
  const hist = new Float64Array(256);
  for (let i = 0; i < n; i++) {
    const v = Math.round(0.299 * img.data[i * 4] + 0.587 * img.data[i * 4 + 1] + 0.114 * img.data[i * 4 + 2]);
    gray[i] = v;
    hist[v]++;
  }
  let total = 0;
  for (let v = 0; v < 256; v++) total += v * hist[v];
  let count = 0;
  let sum = 0;
  let best = -1;
  let threshold = 128;
  for (let v = 0; v < 256; v++) {
    count += hist[v];
    if (!count || count === n) continue;
    sum += v * hist[v];
    const diff = sum / count - (total - sum) / (n - count);
    const between = count * (n - count) * diff * diff;
    if (between > best) {
      best = between;
      threshold = v;
    }
  }
  // Cor da caneta: o tom dos 5% de tinta mais escuros. O corte é relativo a ela, para valer com caneta clara.
  let inkPixels = 0;
  for (let v = 0; v <= threshold; v++) inkPixels += hist[v];
  let pen = 0;
  for (let seen = hist[0]; pen < threshold && seen < inkPixels * 0.05; ) seen += hist[++pen];
  const darkest = pen + (threshold - pen) * DARK_INK;
  const mask = new Uint8Array(n);
  const dark = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    mask[i] = gray[i] <= threshold ? 1 : 0;
    dark[i] = gray[i] <= darkest ? 1 : 0;
  }
  return { mask, dark };
}

/**
 * Segue um traço contínuo a partir de (x, y), subindo ou descendo no máximo um
 * pixel por coluna: o risco feito à mão raramente é reto. Devolve a altura em
 * cada coluna, até o traço acabar.
 */
function followStroke(at: (x: number, y: number) => boolean, x: number, y: number, width: number, drift: number): number[] {
  const path = [y];
  let current = y;
  for (let next = x + 1; next < width; next++) {
    // Preferência por seguir reto; depois, para o lado que volta à altura inicial.
    const back = current > y ? -1 : 1;
    const step = [0, back, -back].find((d) => Math.abs(current + d - y) <= drift && at(next, current + d) && (at(next, current + d - 1) || at(next, current + d + 1)));
    if (step === undefined) break;
    current += step;
    path.push(current);
  }
  return path;
}

/** Grossura da caneta: média dos trechos de tinta na horizontal, no miolo da folha. */
function penWidth(mask: Uint8Array, width: number, height: number, pitch: number): number {
  let sum = 0;
  let count = 0;
  for (let y = Math.round(height * 0.15); y < height * 0.85; y += 7) {
    let run = 0;
    for (let x = Math.round(width * 0.15); x < width * 0.9; x++) {
      if (mask[y * width + x]) run++;
      else {
        if (run && run < pitch * 0.6) {
          sum += Math.min(run, pitch * 0.3);
          count++;
        }
        run = 0;
      }
    }
  }
  return count ? sum / count : 1;
}

/** Altura (y) de cada linha da pauta. */
export function findRuledLines(mask: Uint8Array, width: number, height: number): number[] {
  const rows: number[] = [];
  for (let y = 1; y < height - 1; y++) {
    let dark = 0;
    for (let x = 0; x < width; x++) if (mask[(y - 1) * width + x] || mask[y * width + x] || mask[(y + 1) * width + x]) dark++;
    if (dark > width * 0.75) rows.push(y);
  }
  const lines: number[] = [];
  for (let i = 0; i < rows.length; ) {
    let j = i;
    while (j + 1 < rows.length && rows[j + 1] - rows[j] <= 2) j++;
    lines.push(Math.round((rows[i] + rows[j]) / 2));
    i = j + 1;
  }
  return lines;
}

/** Passe a imagem em tons (filtros "color" ou "gray"): em preto e branco puro, letra emendada parece risco. */
export function findStrikethroughs(img: RasterImage): Strikethrough[] {
  const { width, height } = img;
  const { mask, dark } = inkMasks(img);
  const lines = findRuledLines(mask, width, height);
  if (lines.length < 5) return [];
  const gaps = lines.slice(1).map((y, i) => y - lines[i]).sort((a, b) => a - b);
  const pitch = gaps[Math.floor(gaps.length / 2)];
  if (pitch < MIN_PITCH) return [];
  if (gaps.filter((g) => Math.abs(g - pitch) <= Math.max(2, pitch * 0.12)).length < gaps.length * MIN_REGULAR) return [];

  const at = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height && mask[y * width + x] === 1;
  const solid = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height && dark[y * width + x] === 1;
  const boxes: (StrikeBox & { strokeY: number })[] = [];
  const pen = penWidth(mask, width, height, pitch);
  for (let l = 0; l < lines.length; l++) {
    const base = lines[l];
    // O risco passa pelo meio da letra: acima da pauta e abaixo da linha anterior.
    const top = Math.max(1, base - Math.round(pitch * 0.62));
    const bottom = base - Math.max(3, Math.round(pitch * 0.14));
    const wordBox = (x0: number, x1: number, strokeY: number) => ({ x0, x1, y0: Math.max(0, base - Math.round(pitch * 0.85)), y1: base - 2, strokeY });
    const shorts: { x0: number; x1: number; strokeY: number; rows: Set<number> }[] = [];
    for (let y = top; y <= bottom; y++) {
      for (let x0 = 0; x0 < width; x0++) {
        if (!solid(x0, y) || solid(x0 - 1, y)) continue;
        const path = followStroke(solid, x0, y, width, Math.round(pitch * 0.3));
        const length = path.length;
        if (length < pitch * MIN_SHORT_STRIKE || length > width * MAX_STRIKE) continue;
        if (path.filter((py, i) => i > 0 && py !== path[i - 1]).length > length * MAX_ROUGHNESS) continue;
        if (length < pitch * MAX_SHORT_STRIKE) {
          const x1 = x0 + length - 1;
          const same = shorts.find((s) => Math.min(s.x1, x1) - Math.max(s.x0, x0) > Math.min(s.x1 - s.x0, x1 - x0) * 0.5);
          if (same) {
            same.x0 = Math.min(same.x0, x0);
            same.x1 = Math.max(same.x1, x1);
            same.rows.add(y);
          } else shorts.push({ x0, x1, strokeY: Math.min(...path), rows: new Set([y]) });
        }
        if (length < pitch * MIN_STRIKE) continue;
        // Tinta que sai por cima e por baixo do traço: é o que resta das letras.
        const reach = Math.round(pitch * 0.22);
        let above = 0;
        let below = 0;
        path.forEach((py, i) => {
          let a = false;
          let b = false;
          for (let d = 4; d <= reach; d++) {
            a ||= at(x0 + i, py - d);
            b ||= py + d < base - 2 && at(x0 + i, py + d);
          }
          if (a) above++;
          if (b) below++;
        });
        if (length < pitch * MIN_THIN_STRIKE) {
          let thickness = 0;
          path.forEach((py, i) => {
            let up = 0;
            let down = 0;
            while (up < pitch && at(x0 + i, py - up - 1)) up++;
            while (down < pitch && at(x0 + i, py + down + 1)) down++;
            thickness += Math.min(pitch, up + down + 1);
          });
          if (thickness / length < pitch * THICK) continue;
        }
        if (above < length * 0.3 || below < length * 0.25) continue;
        boxes.push(wordBox(x0, x0 + length - 1, Math.min(...path)));
      }
    }
    for (const s of shorts) if (s.rows.size >= pen * SCRIBBLE) boxes.push(wordBox(s.x0, s.x1, s.strokeY));
  }
  // Várias linhas de pixels do mesmo risco viram uma caixa só.
  const merged: typeof boxes = [];
  for (const box of boxes.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0)) {
    const same = merged.find((m) => m.y0 === box.y0 && box.x0 <= m.x1 + pitch * 0.3 && box.x1 >= m.x0 - pitch * 0.3);
    if (same) {
      same.x0 = Math.min(same.x0, box.x0);
      same.x1 = Math.max(same.x1, box.x1);
      same.strokeY = Math.min(same.strokeY, box.strokeY);
    } else merged.push({ ...box });
  }
  // O aluno risca e escreve a palavra certa em cima: a de cima fica.
  for (const box of merged) {
    let peak = 0;
    let gap = Infinity;
    let top = box.y0;
    // Vão muito perto da pauta é o espaço entre dois riscos, não entre duas palavras.
    const lowest = Math.min(box.strokeY - 1, box.y1 + 2 - Math.round(pitch * 0.35));
    for (let y = box.y0; y <= lowest; y++) {
      let ink = 0;
      for (let x = box.x0; x <= box.x1; x++) if (at(x, y)) ink++;
      ink /= box.x1 - box.x0 + 1;
      if (peak >= MIN_WORD_INK && ink <= peak * MAX_GAP_INK && ink < gap) {
        gap = ink;
        top = y;
      }
      peak = Math.max(peak, ink);
    }
    box.y0 = top;
  }
  // O risco pode não cobrir a palavra toda: segue até a tinta emendada acabar.
  for (const box of merged) {
    const inked = (x: number) => {
      for (let y = box.y0; y <= box.y1 - 2; y++) if (at(x, y)) return true;
      return false;
    };
    // Pouco, para não entrar na palavra seguinte quando o risco encosta nela.
    const limit = Math.round(pitch * 0.5);
    for (let i = 0; i < limit && box.x0 > 0 && inked(box.x0 - 1); i++) box.x0--;
    for (let i = 0; i < limit && box.x1 < width - 1 && inked(box.x1 + 1); i++) box.x1++;
  }
  const kindOf = (box: StrikeBox): StrikeKind => {
    // Linhas da imagem em que a tinta segue sem parar por mais de meia palavra.
    let covered = 0;
    for (let y = box.y0; y <= box.y1; y++) {
      let run = 0;
      let longest = 0;
      for (let x = box.x0; x <= box.x1; x++) {
        const ink = at(x, y) || (y > box.y0 && at(x, y - 1)) || (y < box.y1 && at(x, y + 1));
        run = ink ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      if (longest > (box.x1 - box.x0 + 1) * 0.5) covered++;
    }
    // A folga vertical de 1 px acima soma 2 linhas a cada traço.
    return covered - 2 > pen * MAX_SINGLE_STROKE ? 'rasura' : 'traco';
  };
  // Folga de 1 px para o borrão da borda do traço.
  return merged.map(({ x0, y0, x1, y1 }) => ({ x0: Math.max(0, x0 - 1), y0, x1: Math.min(width - 1, x1 + 1), y1 })).map((box) => ({ ...box, kind: kindOf(box) }));
}

/** O mesmo trecho? Trocar o filtro da imagem muda a caixa em alguns pixels. */
export function sameStrike(a: StrikeBox, b: StrikeBox): boolean {
  return a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
}

/** Recorte da imagem em volta do trecho, para o aluno conferir a palavra. */
export function cropStrike(img: RasterImage, box: StrikeBox, margin = 12): RasterImage {
  const x0 = Math.max(0, box.x0 - margin);
  const y0 = Math.max(0, box.y0 - 4);
  const width = Math.min(img.width - 1, box.x1 + margin) - x0 + 1;
  const height = Math.min(img.height - 1, box.y1 + 4) - y0 + 1;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * img.width + x0) * 4;
    data.set(img.data.subarray(from, from + width * 4), y * width * 4);
  }
  return { width, height, data };
}

/** Cópia da imagem com as palavras riscadas cobertas pela cor do papel. */
export function eraseStrikethroughs(img: RasterImage, boxes: StrikeBox[] = findStrikethroughs(img)): RasterImage {
  const data = new Uint8ClampedArray(img.data);
  for (const box of boxes) {
    // Cor do papel em volta: a média do décimo mais claro da caixa, que pode estar quase toda riscada.
    const pixels: number[] = [];
    for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) pixels.push((y * img.width + x) * 4);
    const light = (i: number) => img.data[i] + img.data[i + 1] + img.data[i + 2];
    const paper = [...pixels].sort((a, b) => light(b) - light(a)).slice(0, Math.max(1, Math.round(pixels.length / 10)));
    const color = [0, 1, 2].map((c) => Math.round(paper.reduce((sum, i) => sum + img.data[i + c], 0) / paper.length));
    for (const i of pixels) for (let c = 0; c < 3; c++) data[i + c] = color[c];
  }
  return { width: img.width, height: img.height, data };
}
