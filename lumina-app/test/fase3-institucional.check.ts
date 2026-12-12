import assert from 'node:assert/strict';
import * as institution from '../src/lib/institution.ts';
import { formatChange, overallText, pct, trendLabel, trendTone } from '../src/lib/institution.ts';

// Variações.
assert.equal(formatChange(7, 'pp'), '+7 p.p.');
assert.equal(formatChange(-6.5, 'pp'), '−6,5 p.p.');
assert.equal(formatChange(25, 'min'), '+25 min');
assert.equal(formatChange(0, 'count'), '±0');
assert.equal(formatChange(null, 'pp'), '—');

// Cores: em "alunos em risco", subir é ruim.
assert.equal(trendTone('up'), 'good');
assert.equal(trendTone('up', true), 'bad');
assert.equal(trendTone('down', true), 'good');
assert.equal(trendTone('same'), 'neutral');
assert.equal(trendTone(null), 'neutral');

// Porcentagem.
assert.equal(pct(62), '62%');
assert.equal(pct(61.5), '61,5%');
assert.equal(pct(null), '—');

// Evolução individual: só o próprio histórico, nunca a média da turma.
assert.equal('versusText' in institution, false, 'a frase "acima/abaixo da média da turma" saiu');
assert.equal(trendLabel('up'), 'Evolução');
assert.equal(trendLabel('same'), 'Estabilidade');
assert.equal(trendLabel('down'), 'Regressão');
assert.equal(trendLabel(null), 'Sem dados para comparar');
assert.equal(overallText('up', 30), 'Você está evoluindo em relação aos 30 dias anteriores.');
assert.equal(overallText('down', 7, false), 'O acerto caiu em relação aos 7 dias anteriores. Vale rever com o aluno os assuntos que caíram.');
for (const t of ['up', 'down', 'same', null] as const) {
  for (const own of [true, false]) assert.doesNotMatch(overallText(t, 30, own), /turma|colega|média/i);
}

console.log('fase 3: evolução individual, cores e frases conferidas.');
