import assert from 'node:assert/strict';
import { attentionTopics, errorsToReview, evePlan, formulasToReview, repertoiresToReview, subjectInExam } from '../src/lib/eve-review.ts';

// Matérias por dia do ENEM.
assert.equal(subjectInExam('Matemática', 'ENEM_DIA_2'), true);
assert.equal(subjectInExam('Matemática', 'ENEM_DIA_1'), false);
assert.equal(subjectInExam('História', 'ENEM_DIA_1'), true);
assert.equal(subjectInExam('Química', 'ENEM_DIA_1'), false);
assert.equal(subjectInExam('Qualquer', 'OUTRA'), true);

// Pontos de atenção: estudados, não dominados, do mais fraco ao menos fraco.
const m = (topicId: string, subject: string, masteryScore: number, status: string, attempts = 5) => ({ topicId, topic: topicId, subject, masteryScore, attempts, status });
const topics = attentionTopics([
  m('a', 'Física', 40, 'PRATICANDO'), m('b', 'Física', 10, 'PRECISA_REFORCO'), m('c', 'Física', 90, 'DOMINADO'),
  m('d', 'Física', 0, 'NAO_ESTUDADO', 0), m('e', 'História', 5, 'PRECISA_REFORCO'),
], 'ENEM_DIA_2');
assert.deepEqual(topics.map((t) => t.topicId), ['b', 'a']);

// Erros: só abertos, os que se repetem primeiro.
const e = (questionId: string, wrongAttempts: number, lastWrongAt: string, status = 'ABERTA', subject = 'Matemática') => ({ questionId, subject, status, wrongAttempts, lastWrongAt });
const errors = errorsToReview([e('1', 1, '2026-12-01'), e('2', 3, '2026-11-01'), e('3', 1, '2026-12-03'), e('4', 5, '2026-12-03', 'DOMINADA'), e('5', 9, '2026-12-03', 'ABERTA', 'Filosofia')], 'ENEM_DIA_2');
assert.deepEqual(errors.map((x) => x.questionId), ['2', '3', '1']);

// Fórmulas: favoritas não decoradas primeiro.
const f = (id: string, isFavorite: boolean, isMemorized: boolean) => ({ id, isFavorite, isMemorized, updatedAt: '2026-12-01' });
assert.deepEqual(formulasToReview([f('dec', false, true), f('fav', true, true), f('nova', false, false), f('top', true, false)]).map((x) => x.id), ['top', 'fav', 'nova', 'dec']);
assert.equal(formulasToReview(Array.from({ length: 20 }, (_, i) => f(String(i), false, false))).length, 10);

// Repertórios: favoritos primeiro, no máximo 6.
assert.deepEqual(repertoiresToReview([{ id: 'x', isFavorite: false, updatedAt: '2026-12-02' }, { id: 'y', isFavorite: true, updatedAt: '2026-12-01' }]).map((x) => x.id), ['y', 'x']);

// Roteiro: 1º dia sem fórmulas, 2º dia sem repertórios, sempre termina no descanso, até 1h30.
const counts = { errors: 3, formulas: 4, repertoires: 2, flashcardsDue: 40 };
const day1 = evePlan('ENEM_DIA_1', counts).map((s) => s.title);
assert.ok(!day1.includes('Passar as fórmulas') && day1.includes('Relembrar repertórios'));
const day2 = evePlan('ENEM_DIA_2', counts);
assert.ok(!day2.some((s) => s.title === 'Relembrar repertórios') && day2.some((s) => s.title === 'Passar as fórmulas'));
assert.equal(day2.at(-1)?.title, 'Parar e descansar');
assert.ok(evePlan('OUTRA', counts).reduce((sum, s) => sum + s.minutes, 0) <= 90);
assert.deepEqual(evePlan('OUTRA', { errors: 0, formulas: 0, repertoires: 0, flashcardsDue: 0 }).map((s) => s.title), ['Parar e descansar']);

console.log('véspera: ok');
