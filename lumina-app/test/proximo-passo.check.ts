import assert from 'node:assert/strict';
import { EMPTY_ONBOARDING, firstSteps, firstStepsDone, nextSteps, onboardingEvents, weakTopics, type NextStepInput, type NextStepTopic } from '../src/lib/next-step.ts';

const base: NextStepInput = { hasSchedule: true, diagnosticPending: false, reviews: null, pendingTasks: [], topics: [], answeredQuestions: 40 };
const topic = (over: Partial<NextStepTopic>): NextStepTopic => ({ topicId: 't1', topic: 'Funções do 1º grau', subjectId: 's1', subject: 'Matemática', attempts: 6, correctAttempts: 2, status: 'APRENDENDO', ...over });

// Aluno novo: cronograma primeiro, depois as primeiras questões; nada de dificuldade inventada.
{
  const steps = nextSteps({ ...base, hasSchedule: false, answeredQuestions: 0 });
  assert.deepEqual(steps.map((s) => s.key), ['schedule', 'first-questions']);
  assert.match(steps[0].reason, /objetivo/);
}

// Sem saber se há cronograma (falha ao carregar), não manda criar um.
assert.ok(!nextSteps({ ...base, hasSchedule: null }).some((s) => s.key === 'schedule'));

// Diagnóstico só com cronograma e se ainda está pendente.
assert.equal(nextSteps({ ...base, diagnosticPending: true })[0].key, 'diagnostic');
assert.ok(!nextSteps({ ...base, hasSchedule: false, diagnosticPending: true, answeredQuestions: 0 }).some((s) => s.key === 'diagnostic'));

// Revisões vencidas explicam de onde vêm.
{
  const [step] = nextSteps({ ...base, reviews: { due: 3, errorNotebook: 2, topics: 1, flashcards: 0, marked: 4 } });
  assert.equal(step.key, 'reviews');
  assert.equal(step.reason, '3 revisões venceram hoje (2 questões do caderno de erros, 1 assunto). Revisar no dia certo é o que fixa o conteúdo.');
}
assert.ok(!nextSteps({ ...base, reviews: { due: 0, errorNotebook: 0, topics: 0, flashcards: 0, marked: 4 } }).some((s) => s.key === 'reviews'));

// Tarefa do dia que cai num assunto fraco diz isso; o reforço não repete o mesmo assunto.
{
  const steps = nextSteps({
    ...base,
    pendingTasks: [{ title: 'Questões de funções', scheduledMinutes: 30, topic: { id: 't1', name: 'Funções do 1º grau', subjectId: 's1' } }],
    topics: [topic({})],
  });
  assert.equal(steps[0].key, 'task');
  assert.match(steps[0].reason, /acertou 2 de 6 questões de Funções do 1º grau/);
  assert.ok(!steps.some((s) => s.key === 'weak-topic'));
}

// Tarefa comum: motivo pelo cronograma, com quantas faltam.
assert.equal(
  nextSteps({ ...base, pendingTasks: [{ title: 'A', scheduledMinutes: 25 }, { title: 'B', scheduledMinutes: 20 }] })[0].reason,
  'É a próxima tarefa do seu cronograma de hoje (25 min); depois dela, 1 outra.',
);

// Reforço de assunto: link filtrado e a frase do pedido.
{
  const [step] = nextSteps({ ...base, topics: [topic({})] });
  assert.equal(step.key, 'weak-topic');
  assert.equal(step.to, '/app/questoes?subjectId=s1&topicId=t1');
  assert.equal(step.reason, 'Você acertou 2 de 6 questões de Funções do 1º grau (Matemática). Revise o conteúdo e resolva cinco questões antes de avançar.');
}

// Dificuldade só com respostas suficientes; ordena do mais fraco.
assert.deepEqual(weakTopics([topic({ attempts: 2, correctAttempts: 0 })]), []);
assert.deepEqual(weakTopics([topic({ topicId: 'a', attempts: 5, correctAttempts: 2 }), topic({ topicId: 'b', attempts: 4, correctAttempts: 1 }), topic({ topicId: 'c', attempts: 10, correctAttempts: 9 })]).map((t) => t.topicId), ['b', 'a']);
assert.equal(weakTopics([topic({ attempts: 8, correctAttempts: 6, status: 'PRECISA_REFORCO' })]).length, 1);

// Nada pendente: diz que há pouco dado quando há pouco dado.
assert.match(nextSteps({ ...base, answeredQuestions: 4 })[0].reason, /Com 4 respostas ainda não dá para apontar uma dificuldade/);
assert.equal(nextSteps({ ...base, answeredQuestions: 40 })[0].reason, 'Nada pendente para hoje. Uma rodada curta de questões mantém o ritmo.');

// No máximo três passos.
assert.equal(nextSteps({ ...base, diagnosticPending: true, reviews: { due: 1, errorNotebook: 1, topics: 0, flashcards: 0, marked: 0 }, pendingTasks: [{ title: 'A', scheduledMinutes: 10 }], topics: [topic({})], answeredQuestions: 0 }).length, 3);

// Primeiros passos: provas são opcionais; diagnóstico depende do cronograma.
{
  const fresh = firstSteps({ hasSchedule: false, examsMarked: 0, diagnosticPending: false, answeredQuestions: 0 });
  assert.equal(fresh.find((s) => s.key === 'diagnostic')!.done, false);
  assert.equal(firstStepsDone(fresh), false);
  assert.equal(firstStepsDone(firstSteps({ hasSchedule: true, examsMarked: 0, diagnosticPending: false, answeredQuestions: 3 })), true);
  assert.equal(firstStepsDone(firstSteps({ hasSchedule: true, examsMarked: 2, diagnosticPending: true, answeredQuestions: 3 })), false);
}

// Marcos do primeiro acesso: sem repetir e sem contar o que já estava feito.
{
  const fresh = firstSteps({ hasSchedule: false, examsMarked: 0, diagnosticPending: false, answeredQuestions: 0 });
  const a = onboardingEvents(fresh, EMPTY_ONBOARDING);
  assert.deepEqual(a.events, [{ name: 'onboarding_started' }]);
  assert.deepEqual(onboardingEvents(fresh, a.memory).events, []);
  const withSchedule = firstSteps({ hasSchedule: true, examsMarked: 0, diagnosticPending: true, answeredQuestions: 0 });
  const b = onboardingEvents(withSchedule, a.memory);
  assert.deepEqual(b.events, [{ name: 'onboarding_step', step: 'schedule' }]);
  const all = firstSteps({ hasSchedule: true, examsMarked: 1, diagnosticPending: false, answeredQuestions: 2 });
  const c = onboardingEvents(all, b.memory);
  assert.deepEqual(c.events.map((e) => e.step ?? e.name), ['exams', 'diagnostic', 'first-activity', 'onboarding_completed']);
  assert.deepEqual(onboardingEvents(all, c.memory).events, []);
  // Aluno antigo, com tudo feito na primeira visita: nada.
  assert.deepEqual(onboardingEvents(all, EMPTY_ONBOARDING).events, []);
  // Começou já com o cronograma: ele não conta como avanço.
  const d = onboardingEvents(withSchedule, EMPTY_ONBOARDING);
  assert.deepEqual(d.memory.done, ['schedule']);
  assert.deepEqual(onboardingEvents(withSchedule, d.memory).events, []);
}

console.log('proximo-passo: ok');
