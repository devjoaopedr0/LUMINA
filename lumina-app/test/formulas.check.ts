import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import katex from 'katex';
import { formulaToTex } from '../src/lib/formula-math.ts';
import { TRAINING_SIZE, answerCard, startTraining, trainingChanges } from '../src/lib/formula-training.ts';

// ------------------------------------------------------------ desenho

const cases: [string, string | null][] = [
  ['x = (-b ± √Δ) / 2a', 'x=\\frac{-b\\pm \\sqrt{Δ}}{2a}'],
  ['Sₙ = (a₁ + aₙ) · n / 2', 'S_{n}=\\frac{\\left(a_{1}+a_{n}\\right)\\cdot n}{2}'],
  ['aₙ = a₁ · q^(n - 1)', 'a_{n}=a_{1}\\cdot q^{n-1}'],
  ['P = casos favoráveis / casos possíveis', 'P=\\frac{\\text{casos favoráveis}}{\\text{casos possíveis}}'],
  ['pH = -log[H⁺]', 'pH=-\\log \\left[H^{+}\\right]'],
  ['R = 0,082', 'R=0{,}082'],
  ['10^-3', '10^{-3}'],
  ['a / b · c', '\\frac{a}{b}\\cdot c'],
  ['a/b/c', '\\frac{\\frac{a}{b}}{c}'],
  ['1/2 mv²', '\\frac{1}{2}\\,mv^{2}'],
  // Duas leituras possíveis: a barra fica como foi digitada.
  ['1/2mv²', '1/2mv^{2}'],
  ['sen x / 2', '\\operatorname{sen} \\,x/2'],
  // LaTeX passa direto, com ou sem cifrões.
  ['\\frac{a}{b}', '\\frac{a}{b}'],
  ['$x^2$', 'x^2'],
  // "e" de ligação não pode virar a variável e; a constante de Euler continua.
  ['x = -b / (2a) e y = 3', 'x=-\\frac{b}{2a}\\text{ e }y=3'],
  ['y = e^x', 'y=e^{x}'],
  ['N = A · e · t', 'N=A\\cdot e\\cdot t'],
  ['2 e x', null],
  // Sem certeza, mostra o texto cru.
  ['(a + b', null],
  ['a + b)', null],
  ['|x| = 2', null],
  ['a @ b', null],
  ['√', null],
  ['   ', null],
];
for (const [input, expected] of cases) assert.equal(formulaToTex(input), expected, input);

// Todo o acervo da Lumina precisa ser desenhado, sem cair no texto cru.
const source = readFileSync(new URL('../../lumina-backend/src/notebooks/platform-content.ts', import.meta.url), 'utf8');
const library = [...source.matchAll(/latex: '((?:[^'\\]|\\.)+)'/g)].map((m) => m[1].replace(/\\\\/g, '\\'));
assert.ok(library.length >= 23, 'acervo não encontrado');
for (const formula of library) {
  const tex = formulaToTex(formula);
  assert.ok(tex, `sem desenho: ${formula}`);
  katex.renderToString(tex, { throwOnError: true, displayMode: true, strict: 'ignore' });
}

// ------------------------------------------------------------- treino

const item = (id: string, isMemorized = false, isPlatform = false) => ({ id, isMemorized, isPlatform });
const items = [item('sabida', true), item('a'), item('b'), item('acervo', false, true)];

let state = startTraining(items, () => 0.5);
assert.equal(state.total, 4);
assert.equal(state.queue.at(-1), 'sabida', 'as que faltam decorar vêm primeiro');
assert.equal(startTraining(Array.from({ length: 50 }, (_, i) => item(`f${i}`))).total, TRAINING_SIZE);

// Quem errou volta no fim, e acertar depois não apaga o erro da primeira tentativa.
const first = state.queue[0];
state = answerCard(state, false);
assert.equal(state.queue.at(-1), first);
assert.equal(state.queue.length, 4);
while (state.queue.length) state = answerCard(state, state.queue[0] !== 'sabida' || 'sabida' in state.firstTry);
assert.equal(state.firstTry[first], false);
assert.equal(Object.keys(state.firstTry).length, 4);
assert.deepEqual(answerCard(state, true), state, 'rodada encerrada não muda');

// Só entra o que muda de fato, e nunca item do acervo.
assert.deepEqual(
  trainingChanges(items, { sabida: false, a: true, b: false, acervo: true }),
  [{ id: 'sabida', isMemorized: false }, { id: 'a', isMemorized: true }],
);

console.log('formulas.check.ts: ok');
