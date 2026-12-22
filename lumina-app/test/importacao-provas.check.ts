import assert from 'node:assert/strict';
import { answerKeyFromPdfText, boxToQuad, figureLabel, importSummary, insertAtCursor, missingNumbers, nextFigureIndex, pagesToRead, pagesToUpload, runPool } from '../src/lib/exam-import.ts';

// Páginas: lê as pendentes e as que falharam, na ordem; envia só as que faltam.
assert.deepEqual(
  pagesToRead([
    { pageNumber: 3, readStatus: 'FAILED' },
    { pageNumber: 1, readStatus: 'DONE' },
    { pageNumber: 2, readStatus: 'PENDING' },
    { pageNumber: 4, readStatus: 'READING' },
  ]),
  [2, 3],
);
assert.deepEqual(pagesToUpload(5, [{ pageNumber: 1 }, { pageNumber: 4 }]), [2, 3, 5]);

// Caixa sugerida → cantos com folga, sem sair da página.
assert.deepEqual(boxToQuad({ x: 0.1, y: 0.2, width: 0.5, height: 0.3 }, 1000, 2000, 0.05), [
  { x: 50, y: 300 },
  { x: 650, y: 300 },
  { x: 650, y: 1100 },
  { x: 50, y: 1100 },
]);
assert.deepEqual(boxToQuad({ x: 0, y: 0.9, width: 1, height: 0.1 }, 100, 100)[2], { x: 100, y: 100 });

// Sequência com buraco: questão que a leitura não pegou.
assert.deepEqual(missingNumbers([93, 91, 95, 92]), [94]);
assert.deepEqual(missingNumbers([7]), []);

// Resumo do topo.
const summary = importSummary({
  paper: { totalPages: 3 },
  pages: [
    { pageNumber: 1, readStatus: 'DONE' },
    { pageNumber: 2, readStatus: 'FAILED' },
  ] as never,
  questions: [
    { type: 'MULTIPLE_CHOICE', hasAnswer: false, needsReview: true, figures: [{ required: true, done: false }, { required: false, done: false }] },
    { type: 'MULTIPLE_CHOICE', hasAnswer: true, needsReview: false, figures: [{ required: true, done: true }] },
    { type: 'DISCURSIVE', hasAnswer: false, needsReview: false, figures: [] },
  ] as never,
});
// A figura que a leitura não marcou como necessária também conta: "done" falso quer dizer marcador ainda no texto.
assert.deepEqual(summary, { total: 3, uploaded: 2, read: 1, failed: 1, questions: 3, figuresPending: 2, withoutAnswer: 1, needsReview: 1 });

// Fila com limite: nunca passa de 2 ao mesmo tempo e para quando pedido.
let running = 0;
let peak = 0;
const done: number[] = [];
await runPool([1, 2, 3, 4, 5], 2, async (n) => {
  running++;
  peak = Math.max(peak, running);
  await new Promise((r) => setTimeout(r, 5));
  done.push(n);
  running--;
});
assert.equal(peak, 2);
assert.deepEqual([...done].sort(), [1, 2, 3, 4, 5]);
const stopped: number[] = [];
await runPool([1, 2, 3, 4], 1, async (n) => void stopped.push(n), () => stopped.length >= 2);
assert.deepEqual(stopped, [1, 2]);

// Gabarito do PDF oficial pelo texto, sem IA.
const inep = 'Azul CADERNO 7 Gabarito 2024 dia º 2 QUESTÃO GABARITO 91 B 92 C 93 E 128 E 129 Anulado 130 C CIÊNCIAS DA NATUREZA';
const expected = [91, 92, 93, 128, 129, 130];
assert.deepEqual(answerKeyFromPdfText(inep, expected), { answers: { 91: 'B', 92: 'C', 93: 'E', 128: 'E', 129: 'X', 130: 'C' }, ambiguous: [] });
// Inglês e espanhol lado a lado: a questão fica para a equipe conferir.
assert.deepEqual(answerKeyFromPdfText('1 B D 2 A A 3 C 4 E', [1, 2, 3, 4])?.ambiguous, [1]);
assert.equal(answerKeyFromPdfText('1 B D 2 A A 3 C 4 E', [1, 2, 3, 4])?.answers[2], 'A');
// Texto que não cobre o caderno (escaneado ou outro caderno): vai para a IA.
assert.equal(answerKeyFromPdfText('Página 2024 sem gabarito 3 A', [91, 92, 93, 94]), null);
// Número de ano ou de página não vira resposta.
assert.equal(answerKeyFromPdfText('Edital 2024 E 91 A 92 B', [91, 92])?.answers['2024'], undefined);

// Alternativa em imagem: o botão diz a letra.
assert.equal(figureLabel({ index: 3, alternative: 'B' }), 'Recortar alternativa B');
assert.equal(figureLabel({ index: 1, alternative: null }), 'Recortar figura 1');

console.log('importação de provas: ok');

// Imagem no enunciado: parágrafo próprio onde está o cursor; sem cursor, no fim.
const img = '![g](asset:a1)';
assert.equal(insertAtCursor('Texto antes. Texto depois.', img, { selectionStart: 12, selectionEnd: 12 }), 'Texto antes.\n\n![g](asset:a1)\n\nTexto depois.');
assert.equal(insertAtCursor('Primeiro.\n\nSegundo.', img, { selectionStart: 11, selectionEnd: 11 }), 'Primeiro.\n\n![g](asset:a1)\n\nSegundo.');
assert.equal(insertAtCursor('Só texto.', img, null), 'Só texto.\n\n![g](asset:a1)\n');
assert.equal(insertAtCursor('Só texto.', img, { selectionStart: 0, selectionEnd: 0 }), 'Só texto.\n\n![g](asset:a1)\n');
assert.equal(insertAtCursor('', img, { selectionStart: 0, selectionEnd: 0 }), '![g](asset:a1)\n');

// Figura nova na importação: próximo N livre, até 20.
assert.equal(nextFigureIndex([]), 1);
assert.equal(nextFigureIndex([{ index: 1 }, { index: 6 }]), 7);
assert.equal(nextFigureIndex([{ index: 20 }]), null);
