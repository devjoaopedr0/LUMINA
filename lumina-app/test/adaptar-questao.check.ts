import assert from 'node:assert/strict';
import { canAdaptQuestions, draftProblem, withAlternativeText, withCorrect, type AdaptedDraft } from '../src/lib/adapt-question.ts';

const draft: AdaptedDraft = {
  stem: 'Qual é o novo preço do produto?',
  explanation: '',
  difficulty: 'FACIL',
  alternatives: [{ text: '170', isCorrect: false }, { text: '180', isCorrect: true }],
};
assert.equal(draftProblem(draft), null);
assert.match(draftProblem({ ...draft, stem: '  ' }) ?? '', /enunciado/);
assert.match(draftProblem({ ...draft, alternatives: [{ text: ' ', isCorrect: false }, draft.alternatives[1]] }) ?? '', /todas/);
assert.match(draftProblem({ ...draft, alternatives: [{ text: '180 ', isCorrect: false }, draft.alternatives[1]] }) ?? '', /repetidas/);
assert.match(draftProblem({ ...draft, alternatives: draft.alternatives.map((a) => ({ ...a, isCorrect: false })) }) ?? '', /correta/);

const explained = draft.alternatives.map((a) => ({ ...a, explanation: 'Motivo antigo.' }));
assert.deepEqual(withAlternativeText(explained, 0, '160'), [{ text: '160', isCorrect: false }, explained[1]]);
assert.deepEqual(withCorrect(explained, 0), [{ text: '170', isCorrect: true }, { text: '180', isCorrect: false }]);

assert.equal(canAdaptQuestions('TEACHER'), true);
for (const type of ['STUDENT_INDEPENDENT', 'STUDENT_INSTITUTION', 'COORDINATOR', 'DIRECTOR', null]) assert.equal(canAdaptQuestions(type), false);

console.log('Adaptar questão: regras da tela conferidas.');
