import assert from 'node:assert/strict';
import { essayScoreRange } from '../src/lib/essay-estimate.ts';

assert.deepEqual(essayScoreRange(620), { min: 460, max: 780 });
// A faixa não sai de 0 a 1000.
assert.deepEqual(essayScoreRange(940), { min: 780, max: 1000 });
assert.deepEqual(essayScoreRange(80), { min: 0, max: 240 });

console.log('nota-estimada: ok');
