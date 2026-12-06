import assert from 'node:assert/strict';
import { groupAchievements, levelPercent, streakMessage, type Achievement } from '../src/lib/gamification.ts';

assert.equal(levelPercent({ level: 2, current: 50, needed: 200 }), 25);
assert.equal(levelPercent({ level: 1, current: 0, needed: 100 }), 0);

assert.match(streakMessage({ current: 0, longest: 4, activeToday: false }), /começar uma sequência/);
assert.equal(streakMessage({ current: 1, longest: 1, activeToday: true }), '1 dia de sequência, contando hoje. Descansar um dia também faz parte.');
assert.match(streakMessage({ current: 3, longest: 5, activeToday: false }), /^3 dias de sequência até ontem/);

const a = (code: string, category: Achievement['category']): Achievement => ({ code, category, title: code, description: '', earned: false, progress: 0, target: 1 });
const groups = groupAchievements([a('Q1', 'QUESTOES'), a('S1', 'CONSTANCIA'), a('Q2', 'QUESTOES')]);
assert.deepEqual(groups.map(([c, l]) => [c, l.map((x) => x.code)]), [['QUESTOES', ['Q1', 'Q2']], ['CONSTANCIA', ['S1']]]);

console.log('gamificação: ok');
