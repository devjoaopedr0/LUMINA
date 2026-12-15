/** Dados simulados usados por mais de uma jornada. */
import type { MockApi } from './mock-api';

const now = '2026-12-10T12:00:00.000Z';
export const SUBJECT = { id: '10000000-0000-4000-8000-000000000001', name: 'Matemática', createdAt: now, updatedAt: now };

export function question(over: Record<string, unknown> = {}) {
  return {
    id: '20000000-0000-4000-8000-000000000001',
    type: 'MULTIPLE_CHOICE',
    status: 'PUBLISHED',
    subject: 'Matemática',
    topic: 'Porcentagem',
    subjectId: SUBJECT.id,
    topicId: null,
    examId: null,
    difficulty: 'EASY',
    exam: 'ENEM',
    year: 2024,
    examNumber: 140,
    stem: 'Um produto de R$ 200,00 teve desconto de 10%. Qual é o novo preço?',
    explanation: '10% de 200 é 20; 200 − 20 = 180.',
    alternatives: [
      { id: 'a1', text: 'R$ 170,00', position: 1 },
      { id: 'a2', text: 'R$ 180,00', position: 2 },
      { id: 'a3', text: 'R$ 190,00', position: 3 },
      { id: 'a4', text: 'R$ 198,00', position: 4 },
      { id: 'a5', text: 'R$ 220,00', position: 5 },
    ],
    progress: null,
    stats: null,
    createdAt: now,
    updatedAt: now,
    ...over,
  };
}

/** Partes comuns do app logado: avisos, salas e convites vazios. */
export function shell(api: MockApi) {
  api
    .on('GET', '/notifications/unread-count', { unread: 0 })
    .on('GET', '/groups/rooms/me', { mine: null })
    .on('GET', '/class-rooms/me', { mine: null })
    .on('GET', '/institutions/invites/pending', null);
}

/** Aluna recém-cadastrada: sem cronograma e sem nenhuma resposta ainda. */
export function newStudent(api: MockApi) {
  shell(api);
  const emptyPage = { items: [], total: 0, page: 1, totalPages: 0, limit: 5 };
  api
    .on('GET', '/study/daily', null)
    .on('GET', '/study/progress', { status: 404, body: { message: 'Você ainda não tem um cronograma.' } })
    .on('GET', '/users/me/questions/performance', { summary: { totalAttempts: 0, correct: 0, accuracy: 0 }, bySubject: [], byTopic: [] })
    .on('GET', '/simulations', [])
    .on('GET', '/essays', { items: [], total: 0, page: 1, totalPages: 0 })
    .on('GET', '/users/me/questions/progress', emptyPage)
    .on('GET', '/users/me/questions/review', emptyPage)
    .on('GET', '/users/me/error-notebook/summary', { total: 0, open: 0, mastered: 0, dueToday: 0, withoutReason: 0, bySubject: [], byTopic: [], byReason: [] })
    .on('GET', '/users/me/review-queue', { generatedAt: now, due: { total: 0, topics: 0, errorNotebook: 0, flashcards: 0, items: [], truncated: false }, manual: { total: 0, items: [], truncated: false }, nextReviewAt: null })
    .on('GET', '/users/me/topic-mastery', [])
    .on('GET', '/exam-calendar/mine', [])
    .on('POST', '/events', { ok: true });
}

/** Cronograma ativo, sem tarefa pendente hoje (o painel do aluno que já começou). */
export function activeSchedule(over: Record<string, unknown> = {}) {
  return {
    id: '40000000-0000-4000-8000-000000000001',
    userId: '00000000-0000-4000-8000-000000000001',
    startDate: '2026-12-01T00:00:00.000Z',
    endDate: '2027-11-01T00:00:00.000Z',
    studyDays: [1, 2, 3, 4, 5],
    dailyMinutes: 90,
    objective: 'ENEM',
    status: 'ACTIVE',
    createdAt: now,
    updatedAt: now,
    scheduleSubjects: [],
    ...over,
  };
}

/** Banco de questões com uma questão de múltipla escolha (a correta é a B). */
export function questionBank(api: MockApi, items = [question()]) {
  shell(api);
  api
    .on('GET', '/subjects', [SUBJECT])
    .on('GET', '/exams', { items: [], total: 0, page: 1, totalPages: 0, limit: 1000 })
    .on('GET', '/enem-matrix', { areas: [], competencies: [], skills: [] })
    .on('GET', '/exam-bank/catalog', [])
    .on('GET', '/questions', { items, total: items.length, page: 1, totalPages: 1, limit: 20 })
    .on('GET', /^\/questions\/[^/]+\/solutions$/, { items: [], total: 0 });
}

/** Cronograma ainda não criado: a tela mostra o formulário em três passos. */
export function noSchedule(api: MockApi) {
  shell(api);
  api
    .on('GET', '/study/schedule', null)
    .on('GET', '/study/subjects', [{ id: SUBJECT.id, name: SUBJECT.name, area: 'MATEMATICA', topics: [] }])
    .on('GET', '/user/vestibular', null);
}
