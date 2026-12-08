import assert from 'node:assert/strict';
import { currentStep, foundationsHint, masteryDelta, outcomeText, planProgress, poolSummary, stepTitle, type LevelingStep } from '../src/lib/leveling.ts';
import { levelingCounts } from '../src/lib/reports.ts';

const step = (kind: LevelingStep['kind'], state: LevelingStep['state'], ids: string[] = []): LevelingStep => ({ kind, title: kind, questionIds: ids, target: ids.length, state, answered: 0, correct: 0, results: {} });

// Progresso: fundamentos e etapas puladas não contam.
const steps = [step('VIDEO', 'AVAILABLE'), step('EASY', 'DONE', ['a']), step('MEDIUM', 'AVAILABLE', ['b']), step('HARD', 'SKIPPED'), step('REVIEW', 'LOCKED'), step('REASSESS', 'LOCKED')];
assert.equal(planProgress({ steps }), 25);
assert.equal(currentStep({ steps })?.kind, 'MEDIUM');
assert.equal(currentStep({ steps: [step('VIDEO', 'AVAILABLE'), step('REVIEW', 'WAITING', ['a'])] }), null);
assert.equal(planProgress({ steps: [] }), 0);

// Títulos pelo tipo: planos antigos guardaram "Começar pelas fáceis" e afins.
assert.deepEqual(steps.map((s) => stepTitle(s, 'Frações')), [
  'Fundamentos de Frações: estudar o conteúdo',
  'Base: questões fáceis',
  'Aplicação: questões médias',
  'Avanço: questões difíceis',
  'Consolidação',
  'Reavaliação do domínio',
]);

assert.equal(masteryDelta({ baselineMastery: 30, currentMastery: 55 }), 25);
assert.equal(masteryDelta({ baselineMastery: null, currentMastery: 55 }), null);

assert.equal(poolSummary({ topic: 6, skill: 0, subject: 0, skills: [] }), null);
assert.equal(poolSummary({ topic: 2, skill: 3, subject: 5, skills: ['MT-H3'] }), 'O banco tem poucas questões deste assunto; o nivelamento usa 2 do assunto, 3 da mesma habilidade do ENEM, 5 da matéria.');

// Reavaliação: avançar ou seguir desenvolvendo, sem tom de punição.
assert.equal(outcomeText({ outcome: 'READY', topicName: 'Frações', baselineMastery: 40, currentMastery: 78 }), 'Pronto para avançar: Frações está consolidado. Domínio: 40 → 78 (+38 pontos).');
assert.match(outcomeText({ outcome: 'KEEP_DEVELOPING', topicName: 'Frações', baselineMastery: 40, currentMastery: 52 }), /ainda está em desenvolvimento/);
assert.equal(foundationsHint({ foundationsFirst: [] }), null);
assert.equal(foundationsHint({ foundationsFirst: ['Frações', 'Porcentagem'] }), 'Antes, vale firmar: Frações, Porcentagem.');

// Relatórios salvos antes da mudança guardam "recoveryPlans".
assert.deepEqual(levelingCounts({ recoveryPlans: { active: 2 } }), { active: 2 });
assert.deepEqual(levelingCounts({ levelingPlans: { active: 1 } }), { active: 1 });
assert.deepEqual(levelingCounts({}), { active: 0 });
console.log('nivelamento: ok');
