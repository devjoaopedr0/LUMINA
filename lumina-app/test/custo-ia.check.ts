import assert from 'node:assert/strict';
import { brl, dayLabel, tokens, toBrl } from '../src/lib/ai-costs.ts';

const nbsp = (s: string) => s.replace(/ /g, ' ');
assert.equal(nbsp(brl(4.5)), 'R$ 4,50');
// Abaixo de 10 centavos, 4 casas: o custo de uma chamada é fração de centavo.
assert.equal(nbsp(brl(0.0165)), 'R$ 0,0165');
assert.equal(nbsp(brl(0)), 'R$ 0,00');
assert.equal(tokens(850), '850');
assert.equal(tokens(1234), '1,2 mil');
assert.equal(tokens(2_500_000), '2,5 mi');
assert.equal(toBrl(2, { usdToBrl: 5.5 }), 11);
assert.equal(dayLabel('2026-12-28'), '28/12');
assert.equal(dayLabel('2026-12-28T23:10:00Z'), '28/12');

console.log('custo-ia: ok');
