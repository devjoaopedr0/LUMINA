import assert from 'node:assert/strict';
import { formatGoalAmount, goalPercent, goalPeriodLabel, goalStatus, type PersonalGoal } from '../src/lib/goals.ts';

const base: PersonalGoal = { id: 'g', metric: 'QUESTIONS', target: 100, period: 'WEEKLY', start: '2026-11-30', end: '2026-12-06', progress: 40, done: false, daysLeft: 2, finished: false };

assert.equal(formatGoalAmount('STUDY_MINUTES', 45), '45 min');
assert.equal(formatGoalAmount('STUDY_MINUTES', 120), '2 h');
assert.equal(formatGoalAmount('STUDY_MINUTES', 135), '2 h 15 min');
assert.equal(formatGoalAmount('QUESTIONS', 1), '1 questão');
assert.equal(formatGoalAmount('QUESTIONS', 3), '3 questões');
assert.equal(formatGoalAmount('ESSAYS', 1), '1 redação');
assert.equal(formatGoalAmount('STUDY_DAYS', 1), '1 dia');

assert.equal(goalPercent(base), 40);
assert.equal(goalPercent({ progress: 250, target: 100 }), 100);
assert.equal(goalPeriodLabel(base), 'Semana de 30/11 a 06/12');
assert.equal(goalPeriodLabel({ ...base, period: 'CUSTOM' }), 'De 30/11 a 06/12');

assert.equal(goalStatus(base), 'Faltam 60 questões. O período termina em 06/12.');
assert.equal(goalStatus({ ...base, daysLeft: 0 }), 'Hoje é o último dia: faltam 60 questões.');
assert.equal(goalStatus({ ...base, progress: 100, done: true }), 'Meta cumprida!');
assert.match(goalStatus({ ...base, period: 'CUSTOM', finished: true, daysLeft: 0 }), /Período encerrado/);

console.log('metas: ok');
