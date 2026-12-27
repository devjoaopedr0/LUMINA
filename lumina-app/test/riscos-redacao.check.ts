import assert from 'node:assert/strict';
import { cropStrike, eraseStrikethroughs, findStrikethroughs, sameStrike } from '../src/lib/strikethrough.ts';
import type { RasterImage } from '../src/lib/doc-scanner.ts';

// Folha sintética: 10 linhas de pauta a cada 32 px e "palavras" feitas de hastes.
const W = 800;
const H = 360;
const PITCH = 32;
function sheet(ruled = true) {
  const img: RasterImage = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4).fill(255) };
  const ink = (x: number, y: number) => img.data.set([20, 20, 20, 255], (y * W + x) * 4);
  const rect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) ink(x, y);
  };
  if (ruled) for (let l = 1; l <= 10; l++) rect(0, l * PITCH, W - 1, l * PITCH + 1);
  /** Letras: hastes de 3 px a cada 9 px, sentadas na pauta. */
  const word = (line: number, x: number, letters: number) => {
    for (let i = 0; i < letters; i++) rect(x + i * 9, line * PITCH - 19, x + i * 9 + 2, line * PITCH - 3);
  };
  return { img, rect, word };
}
const dark = (img: RasterImage, x0: number, y0: number, x1: number, y1: number) => {
  let n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (img.data[(y * W + x) * 4] < 128) n++;
  return n;
};

const { img, rect, word } = sheet();
word(3, 100, 10);
word(3, 240, 10); // riscada
rect(238, 3 * PITCH - 12, 326, 3 * PITCH - 10);
word(3, 370, 10);
rect(500, 5 * PITCH - 12, 560, 5 * PITCH - 9); // travessão: sem letra por baixo
word(6, 100, 3);
rect(96, 6 * PITCH - 20, 122, 6 * PITCH - 18); // barra de T: curta

const found = findStrikethroughs(img);
assert.equal(found.length, 1, 'só a palavra riscada');
assert.ok(found[0].x0 >= 225 && found[0].x0 <= 240 && found[0].x1 >= 325 && found[0].x1 <= 345);

assert.equal(found[0].kind, 'traco', 'um traço simples');

// Mais de um traço, ou borrão, é rasura.
const twice = sheet();
twice.word(3, 240, 10);
twice.rect(238, 3 * PITCH - 15, 326, 3 * PITCH - 12);
twice.rect(238, 3 * PITCH - 8, 326, 3 * PITCH - 5);
assert.deepEqual(findStrikethroughs(twice.img).map((s) => s.kind), ['rasura']);
const blot = sheet();
blot.word(3, 240, 10);
blot.rect(238, 3 * PITCH - 16, 326, 3 * PITCH - 6);
for (let x = 242; x < 326; x += 6) blot.rect(x, 3 * PITCH - 21, x + 2, 3 * PITCH - 3);
assert.deepEqual(findStrikethroughs(blot.img).map((s) => s.kind), ['rasura']);

// Palavra curta ("que") rabiscada some; a mesma palavra com uma barra só, como a do T, fica.
const short = sheet();
short.word(3, 240, 4);
short.rect(238, 3 * PITCH - 16, 270, 3 * PITCH - 13);
short.rect(238, 3 * PITCH - 9, 270, 3 * PITCH - 6);
short.word(3, 400, 4);
short.rect(398, 3 * PITCH - 13, 430, 3 * PITCH - 11);
const scribbled = findStrikethroughs(short.img);
assert.deepEqual(scribbled.map((s) => s.kind), ['rasura']);
assert.ok(scribbled[0].x0 < 245 && scribbled[0].x1 < 300);

const clean = eraseStrikethroughs(img, found);
assert.equal(dark(clean, 238, 3 * PITCH - 20, 328, 3 * PITCH - 3), 0, 'a palavra riscada some');
assert.equal(dark(clean, 100, 3 * PITCH - 20, 190, 3 * PITCH - 3), dark(img, 100, 3 * PITCH - 20, 190, 3 * PITCH - 3), 'a vizinha fica');
assert.equal(dark(clean, 0, 3 * PITCH, W - 1, 3 * PITCH + 1), W * 2, 'a pauta fica');
assert.ok(dark(img, 238, 3 * PITCH - 20, 328, 3 * PITCH - 3) > 0, 'a imagem original não muda');

// O aluno confere o recorte, e a escolha dele sobrevive à troca de filtro.
const crop = cropStrike(img, found[0]);
assert.equal(crop.data.length, crop.width * crop.height * 4);
assert.ok(dark(crop, 0, 0, crop.width - 1, crop.height - 1) > 0, 'o recorte mostra a palavra');
assert.ok(sameStrike(found[0], { ...found[0], x0: found[0].x0 + 3, y1: found[0].y1 + 1 }));
assert.ok(!sameStrike(found[0], { ...found[0], x0: 370, x1: 460 }));

// Palavra certa escrita por cima da riscada: só a riscada some.
const fixed = sheet();
const mid = 4 * PITCH;
for (let i = 0; i < 10; i++) {
  fixed.rect(240 + i * 9, mid - 12, 240 + i * 9 + 2, mid - 3);
  fixed.rect(240 + i * 9, mid - 26, 240 + i * 9 + 4, mid - 18);
}
fixed.rect(238, mid - 9, 326, mid - 7);
const under = findStrikethroughs(fixed.img);
assert.equal(under.length, 1);
const kept = eraseStrikethroughs(fixed.img, under);
assert.equal(dark(kept, 238, mid - 26, 330, mid - 18), dark(fixed.img, 238, mid - 26, 330, mid - 18), 'a palavra de cima fica');
assert.equal(dark(kept, 238, mid - 12, 328, mid - 3), 0, 'a riscada some');

// Letras emendadas pelo desfoque: o trecho entre elas é cinza, não é risco.
const blurred = sheet();
blurred.word(3, 240, 10);
for (let y = 3 * PITCH - 12; y <= 3 * PITCH - 9; y++) for (let x = 238; x <= 326; x++) {
  const i = (y * W + x) * 4;
  if (blurred.img.data[i] > 100) blurred.img.data.set([110, 110, 110, 255], i);
}
assert.deepEqual(findStrikethroughs(blurred.img), []);

// Sem pauta reconhecida, não mexe em nada.
const plain = sheet(false);
plain.word(3, 240, 10);
plain.rect(238, 3 * PITCH - 12, 326, 3 * PITCH - 9);
assert.deepEqual(findStrikethroughs(plain.img), []);

console.log('riscos-redacao: ok');
