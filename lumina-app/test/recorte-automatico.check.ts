import assert from 'node:assert/strict';
import { iou, plain, refineFigureBox, runs, textLinesOf, transcribedLines, cropRaster } from '../src/lib/auto-crop.ts';

// Página 1000×1400 branca, com retângulos pretos.
const W = 1000, H = 1400;
function page(rects: [number, number, number, number][]) {
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (const [x, y, w, h] of rects) for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) data.fill(0, (yy * W + xx) * 4, (yy * W + xx) * 4 + 3);
  return { width: W, height: H, data };
}
// Parágrafo (linhas de 14px com 6px entre elas), figura em 400–700, crédito, coluna da direita.
const lines = (y0: number, n: number): [number, number, number, number][] => Array.from({ length: n }, (_, i) => [60, y0 + i * 20, 400, 14]);
const figure: [number, number, number, number] = [80, 400, 360, 300];
const img = page([...lines(200, 8), figure, ...lines(760, 3), [560, 380, 380, 340]]);

assert.deepEqual(runs([0, 1, 1, 0, 0, 0, 1, 0, 1], 2), [[1, 3], [6, 9]]);
assert.equal(plain('Questão  Ação!'), 'questao acao');

// Caixa da IA pegando uma linha do parágrafo e cortando o fim da figura.
const ai = { x: 0.07, y: 330 / H, width: 0.38, height: 330 / H };
const r = refineFigureBox(img, ai);
assert.ok(r.confident, r.reason);
assert.ok(Math.abs(r.box.y * H - 400) < 12, `topo ${r.box.y * H}`);
assert.ok(Math.abs((r.box.y + r.box.height) * H - 700) < 12, `base ${(r.box.y + r.box.height) * H}`);
assert.ok(r.box.x * W > 70 && (r.box.x + r.box.width) * W < 452, 'não invade a outra coluna');

// Figura grudada no texto do enunciado: as linhas já transcritas viram branco.
const glued = page([...lines(380, 1), [80, 396, 360, 300]]);
const items = [{ text: 'Observe o gráfico a seguir, publicado em 2020.', box: { x: 0.06, y: 380 / H, width: 0.4, height: 14 / H } }, { text: '10', box: { x: 0.1, y: 0.4, width: 0.01, height: 0.01 } }];
const mask = transcribedLines(items, 'Observe o gráfico a seguir, publicado em 2020. [Figura 1] Qual é o valor 10?');
assert.equal(mask.length, 1, 'rótulos curtos não contam');

// PDF com uma palavra por trecho (texto justificado): junta em linha, sem emendar a outra coluna.
const words = ['Tem-se', 'observado', 'que', 'o', 'volume', 'de', 'chuvas'].map((w, i) => ({ text: w, box: { x: 0.06 + i * 0.05, y: 0.1, width: 0.045, height: 0.012 } }));
const other = { text: 'Outra coluna da página', box: { x: 0.55, y: 0.1, width: 0.3, height: 0.012 } };
const joined = textLinesOf([...words, other]);
assert.equal(joined.length, 2);
assert.equal(joined[0].text, 'Tem-se observado que o volume de chuvas');
// Hifenização no fim da linha: "figu-" ainda conta.
assert.equal(transcribedLines([{ text: 'Observe a seguir figu-', box: { x: 0, y: 0, width: 0.4, height: 0.01 } }], 'Observe a figura a seguir').length, 0, 'poucas palavras');
assert.equal(transcribedLines([{ text: 'observado que o volume de chuvas é similar em alguns pon-', box: { x: 0, y: 0, width: 0.4, height: 0.01 } }], 'Tem-se observado que o volume de chuvas é similar em alguns pontos').length, 1);
// Número da questão sai do recorte; números do gráfico não.
assert.equal(transcribedLines([{ text: '04', box: { x: 0, y: 0, width: 0.02, height: 0.01 } }, { text: '70', box: { x: 0.2, y: 0.2, width: 0.02, height: 0.01 } }], '', [4]).length, 1);
const g = refineFigureBox(glued, { x: 0.07, y: 370 / H, width: 0.38, height: 330 / H }, mask);
assert.ok(g.confident, g.reason);
assert.ok(g.box.y * H > 380, `sem a linha do enunciado: ${g.box.y * H}`);

// Caixa muito longe da figura: não recorta sozinho.
const far = refineFigureBox(img, { x: 0.07, y: 1000 / H, width: 0.38, height: 300 / H });
assert.equal(far.confident, false);
assert.ok(iou(ai, ai) > 0.99);

const c = cropRaster(img, { x: 0.08, y: 400 / H, width: 0.36, height: 300 / H });
assert.equal(c.width, 360);
assert.equal(c.data[0], 0);
// Fio vertical entre as colunas, colado ao texto: não pode juntar o parágrafo à figura.
const ruled = page([...lines(200, 8), figure, ...lines(760, 3), [470, 0, 2, H]]);
const rr = refineFigureBox(ruled, ai, [...lines(200, 8), ...lines(760, 3)].map(([x, y, w, h]) => ({ x: x / W, y: y / H, width: w / W, height: h / H })));
assert.ok(rr.confident, rr.reason);
assert.ok((rr.box.y + rr.box.height) * H < 712, `base com fio ${(rr.box.y + rr.box.height) * H}`);
// A máscara da coluna vizinha cobre parte do fio: ele ainda conta como fio.
const half = [...lines(200, 8), ...lines(760, 3)].map(([x, y, w, h]) => ({ x: x / W, y: y / H, width: w / W, height: h / H }));
const rightCol = Array.from({ length: 30 }, (_, i) => ({ x: 468 / W, y: (100 + i * 20) / H, width: 0.3, height: 14 / H }));
const rh = refineFigureBox(ruled, ai, [...half, ...rightCol]);
assert.ok((rh.box.y + rh.box.height) * H < 712, `base com fio mascarado ${(rh.box.y + rh.box.height) * H}`);
// Última linha curta do parágrafo, logo abaixo de uma linha transcrita, também sai.
const para = [
  { text: 'Com base em seus conhecimentos sobre a dinâmica', box: { x: 0.06, y: 0.394, width: 0.4, height: 0.012 } },
  { text: 'possível concluir:', box: { x: 0.06, y: 0.407, width: 0.15, height: 0.012 } },
  { text: 'Tempo (s)', box: { x: 0.2, y: 0.6, width: 0.05, height: 0.012 } },
];
assert.equal(transcribedLines(para, 'Com base em seus conhecimentos sobre a dinâmica, é possível concluir: tempo').length, 2, 'rótulo isolado fica');
// Linha solta, pequena e longe da figura, dentro da caixa da IA: fica de fora.
const tail = page([figure, [60, 900, 300, 14]]);
const tr = refineFigureBox(tail, { x: 0.07, y: 390 / H, width: 0.38, height: 540 / H });
assert.ok((tr.box.y + tr.box.height) * H < 712, `sem a linha solta ${(tr.box.y + tr.box.height) * H}`);
// Legenda logo abaixo do gráfico, fora da caixa da IA: entra quando há texto do PDF.
const legend = page([figure, [80, 716, 200, 14], [80, 736, 200, 14], ...lines(800, 3)]);
const textBelow = lines(800, 3).map(([x, y, w, h]) => ({ x: x / W, y: y / H, width: w / W, height: h / H }));
const lg = refineFigureBox(legend, { x: 0.07, y: 395 / H, width: 0.38, height: 310 / H }, textBelow);
assert.ok((lg.box.y + lg.box.height) * H > 745 && (lg.box.y + lg.box.height) * H < 790, `com legenda e sem o texto ${(lg.box.y + lg.box.height) * H}`);
// Alternativa em imagem que pegaria a vizinha: com ajuste frouxo, não recorta sozinha.
const pair = page([[80, 400, 360, 120], [80, 530, 360, 120]]);
assert.equal(refineFigureBox(pair, { x: 0.07, y: 395 / H, width: 0.38, height: 100 / H }, [], { strict: true }).confident, false);
// Duas figuras coladas: a extensão para na caixa da outra.
const two = page([figure, [80, 716, 360, 200]]);
const t1 = refineFigureBox(two, { x: 0.07, y: 395 / H, width: 0.38, height: 310 / H }, textBelow, { others: [{ x: 0.07, y: 712 / H, width: 0.38, height: 210 / H }] });
assert.ok((t1.box.y + t1.box.height) * H < 712, `não invade a outra figura ${(t1.box.y + t1.box.height) * H}`);
console.log('recorte-automatico: ok');
