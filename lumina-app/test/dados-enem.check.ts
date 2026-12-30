import assert from 'node:assert/strict';
import { enemStatsMessage } from '../src/lib/enem-item-stats.ts';
import type { EnemItemStats } from '../src/lib/api.ts';

const stats = (over: Partial<EnemItemStats> = {}): EnemItemStats => ({
  year: 2025, participants: 1000, correctPercent: 45, alternatives: [], topWrong: { position: 3, percent: 30.4 }, bands: [], ...over,
});

assert.equal(enemStatsMessage(stats(), 1, true), '45% dos participantes acertaram, como você.');
assert.match(enemStatsMessage(stats({ correctPercent: 18 }), 1, true), /^Só 18% acertaram/);
// Marcou o erro mais comum: a frase diz isso, mesmo em questão fácil.
assert.match(enemStatsMessage(stats({ correctPercent: 65 }), 3, false), /Você marcou a C, o erro mais comum: 30% fizeram o mesmo/);
assert.match(enemStatsMessage(stats({ correctPercent: 72 }), 2, false), /vale garantir/);
assert.equal(enemStatsMessage(stats(), 2, false), '45% dos participantes acertaram. O erro mais comum foi a C, com 30%.');
console.log('dados do ENEM: ok');
