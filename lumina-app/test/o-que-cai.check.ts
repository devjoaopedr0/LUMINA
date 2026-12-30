import assert from 'node:assert/strict';
import { practiceLink, rankIncidence, shareLabel, studyFirst, studyReason } from '../src/lib/incidence.ts';
import type { TopicIncidence, TopicMasteryEntry } from '../src/lib/api.ts';

const topic = (topicId: string, questions: number) => ({ topicId, topic: topicId, subjectId: 's', subject: 'Matemática', questions, years: [2025] });
const incidence = (...counts: [string, number][]): TopicIncidence => ({ exam: 'ENEM', questions: counts.reduce((n, [, q]) => n + q, 0), years: [2025], topics: counts.map(([id, q]) => topic(id, q)) });
const mastery = (topicId: string, over: Partial<TopicMasteryEntry>): TopicMasteryEntry => ({
  id: topicId, topicId, topic: topicId, subjectId: 's', subject: 'Matemática', masteryScore: 0, attempts: 5, correctAttempts: 0, correctStreak: 0,
  status: 'APRENDENDO', lastStudiedAt: null, nextReviewAt: null, due: false, ...over,
});

// Metade das questões = cai muito; até 80% = às vezes; o resto, pouco.
{
  const ranked = rankIncidence(incidence(['c', 20], ['a', 50], ['b', 30], ['d', 0]), []);
  assert.deepEqual(ranked.map((t) => [t.topicId, t.level]), [['a', 'MUITO'], ['b', 'AS_VEZES'], ['c', 'POUCO'], ['d', 'POUCO']]);
  assert.equal(ranked[0].share, 0.5);
}
// Mesma quantidade, mesmo grupo.
assert.equal(new Set(rankIncidence(incidence(['a', 5], ['b', 5], ['c', 5], ['d', 5]), []).map((t) => t.level)).size, 1);
assert.deepEqual(rankIncidence(incidence(), []), []);

// Por onde começar: cai muito e falta dominar; o dominado sai.
{
  const ranked = rankIncidence(incidence(['dominado', 90], ['quase', 60], ['novo', 40], ['raro', 2]), [
    mastery('dominado', { masteryScore: 80, status: 'DOMINADO' }),
    mastery('quase', { masteryScore: 70, status: 'PRATICANDO' }),
  ]);
  assert.deepEqual(studyFirst(ranked).map((t) => t.topicId), ['novo', 'quase', 'raro']);
  assert.equal(studyFirst(ranked, 1).length, 1);
}

// Com poucas respostas, não afirma dificuldade.
{
  const reason = (entry?: Partial<TopicMasteryEntry>) => studyReason(rankIncidence(incidence(['a', 1]), entry ? [mastery('a', entry)] : [])[0]);
  assert.match(reason(), /ainda não respondeu/);
  assert.match(reason({ attempts: 2, correctAttempts: 0 }), /pouco para saber/);
  assert.equal(reason({ attempts: 8, correctAttempts: 3 }), 'Você acertou 3 de 8 neste assunto.');
}

assert.equal(shareLabel(0.0314), '3,1%');
assert.equal(shareLabel(0.0004), 'menos de 0,1%');
assert.equal(practiceLink({ subjectId: 's', topicId: 't' }, 'ENEM'), '/app/questoes?subjectId=s&topicId=t&exam=ENEM');
assert.equal(practiceLink({ subjectId: 's', topicId: 't' }), '/app/questoes?subjectId=s&topicId=t');
console.log('o que mais cai: ok');
