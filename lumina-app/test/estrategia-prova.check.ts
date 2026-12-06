import assert from 'node:assert/strict';
import { addTime, clearTimes, formatDuration, loadTimes, MAX_SECONDS_PER_QUESTION, mostVisible, saveTimes, withTimes } from '../src/lib/question-timer.ts';

// Questão mais visível: a de maior área na tela, acima do mínimo; empate fica com a primeira.
assert.equal(mostVisible(new Map()), null);
assert.equal(mostVisible(new Map([[3, 0.1]])), null, 'enunciado quase fora da tela não conta');
assert.equal(mostVisible(new Map([[3, 0.4], [4, 0.9], [5, 0.2]])), 4);
assert.equal(mostVisible(new Map([[7, 0.6], [6, 0.6]])), 6);

// Soma por questão, sem passar do teto e sem nada fora da tela.
let times = addTime({}, 2, 1);
times = addTime(times, 2, 1);
times = addTime(times, 5, 1);
times = addTime(times, null, 1);
assert.deepEqual(times, { 2: 2, 5: 1 });
assert.equal(addTime({ 1: MAX_SECONDS_PER_QUESTION }, 1, 10)[1], MAX_SECONDS_PER_QUESTION);

// Envio: só leva o tempo de quem foi medido.
assert.deepEqual(
  withTimes([{ position: 1, selectedPosition: 2 }, { position: 2, selectedPosition: 0 }], { 1: 95.4 }),
  [{ position: 1, selectedPosition: 2, timeSeconds: 95 }, { position: 2, selectedPosition: 0 }],
);

// Guardado por simulado: recarregar a página não zera a contagem.
const memory = new Map<string, string>();
const storage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => { memory.set(k, v); },
  removeItem: (k: string) => { memory.delete(k); },
};
saveTimes('sim-1', { 1: 30, 2: 45 }, storage);
assert.deepEqual(loadTimes('sim-1', storage), { 1: 30, 2: 45 });
assert.deepEqual(loadTimes('sim-2', storage), {});
memory.set('lumina:simulado:tempo:sim-3', '{"1":"x","2":-5,"abc":10,"4":12}');
assert.deepEqual(loadTimes('sim-3', storage), { 4: 12 }, 'valores estragados são ignorados');
memory.set('lumina:simulado:tempo:sim-4', 'não é json');
assert.deepEqual(loadTimes('sim-4', storage), {});
clearTimes('sim-1', storage);
assert.deepEqual(loadTimes('sim-1', storage), {});

assert.equal(formatDuration(42), '42 s');
assert.equal(formatDuration(180), '3 min');
assert.equal(formatDuration(200), '3 min 20 s');
assert.equal(formatDuration(3900), '1 h 5 min');

console.log('estratégia de prova: ok');
