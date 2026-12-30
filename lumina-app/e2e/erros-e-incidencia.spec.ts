import { test, expect } from './mock-api';
import { newStudent } from './fixtures';

const incidence = {
  exam: 'ENEM', questions: 200, years: [2026, 2025, 2024],
  topics: [
    { topicId: 't-razao', topic: 'Razão e Proporção', subjectId: 's-mat', subject: 'Matemática', questions: 81, years: [2026, 2025, 2024] },
    { topicId: 't-eco', topic: 'Ecologia', subjectId: 's-bio', subject: 'Biologia', questions: 60, years: [2026, 2025] },
    { topicId: 't-geo', topic: 'Geometria Espacial', subjectId: 's-mat', subject: 'Matemática', questions: 40, years: [2025] },
    { topicId: 't-log', topic: 'Logaritmo', subjectId: 's-mat', subject: 'Matemática', questions: 19, years: [2024] },
  ],
};
const mastery = (topicId: string, topic: string, over: object) => ({
  id: topicId, subjectId: 's-mat', subject: 'Matemática', topicId, topic, masteryScore: 30, attempts: 6, correctAttempts: 2, correctStreak: 0,
  status: 'APRENDENDO', lastStudiedAt: null, nextReviewAt: null, due: false, ...over,
});

test('o que mais cai: ordena o estudo pela prova e pelo domínio, e abre o banco no assunto', async ({ page, api }, info) => {
  newStudent(api);
  await api.signIn({ studyTracks: ['ENEM'] });
  api
    .on('GET', '/topic-incidence', incidence)
    .on('GET', '/users/me/topic-mastery', [
      mastery('t-razao', 'Razão e Proporção', { masteryScore: 90, status: 'DOMINADO', correctAttempts: 6 }),
      mastery('t-geo', 'Geometria Espacial', {}),
    ])
    .on('GET', '/questions', { items: [], total: 0, page: 1, totalPages: 0, limit: 10 });
  await page.goto('/app/dominio?visao=o-que-cai');

  const first = page.getByRole('region', { name: 'Comece por aqui' });
  await expect(first.getByRole('listitem')).toHaveCount(3);
  await expect(first.getByRole('listitem').first()).toContainText('Ecologia');
  await expect(first).toContainText('Você acertou 2 de 6 neste assunto.');
  await expect(first).not.toContainText('Razão e Proporção');
  const all = page.getByRole('region', { name: 'Todos os assuntos' });
  await expect(all.getByRole('listitem').first()).toContainText('Cai muito');
  await expect(all.getByRole('listitem').first()).toContainText('Dominado');
  await expect(all.getByRole('listitem').first()).toContainText('em 3 de 3 anos');
  await page.screenshot({ path: info.outputPath('incidencia.png'), fullPage: true });

  await page.getByLabel('Buscar assunto').fill('logarit');
  await expect(all.getByRole('listitem')).toHaveCount(1);
  await page.getByLabel('Buscar assunto').fill('');
  await page.getByLabel('Matéria').selectOption('Biologia');
  await expect(all.getByRole('listitem')).toHaveCount(1);
  await expect(page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).resolves.toBe(true);

  await first.getByRole('link', { name: 'Praticar Ecologia' }).click();
  await expect(page).toHaveURL(/subjectId=s-bio&topicId=t-eco&exam=ENEM/);
  await expect.poll(() => api.calls.filter((c) => c.path === '/questions').at(-1)?.url ?? '').toMatch(/topicId=t-eco/);
  expect(api.calls.filter((c) => c.path === '/questions').at(-1)!.url).toMatch(/exam[^&]*=ENEM/);
});

test('trocar a prova busca a contagem dela', async ({ page, api }) => {
  newStudent(api);
  await api.signIn({ studyTracks: ['ENEM'] });
  api.on('GET', '/topic-incidence', ({ url }) => ({ ...incidence, exam: url.searchParams.get('exam') }));
  await page.goto('/app/dominio');
  await page.getByRole('tab', { name: 'O que mais cai' }).click();
  await expect(page.getByText(/da prova ENEM/)).toBeVisible();
  await page.getByLabel('Prova').selectOption('FUVEST');
  await expect(page.getByText(/da prova FUVEST/)).toBeVisible();
});

test('resultado do simulado mostra quanto custou cada erro', async ({ page, api }, info) => {
  newStudent(api);
  await api.signIn();
  const items = Array.from({ length: 12 }, (_, i) => ({
    id: `i${i}`, questionId: `q${i}`, position: i + 1, stem: `Enunciado ${i + 1}`, subject: 'Matemática', area: null,
    alternatives: [1, 2, 3, 4, 5].map((position) => ({ position, text: `Opção ${position}` })),
  }));
  const miss = (position: number, points: number, over: object = {}) => ({
    position, area: 'MATEMATICA', subject: 'Matemática', topic: 'Porcentagem', subjectId: 's-mat', topicId: 't-porc', difficulty: 'MEDIA', blank: false, points, ...over,
  });
  const misses = [miss(4, 24, { difficulty: 'FACIL' }), miss(1, 16), miss(2, 16), miss(7, 14, { blank: true }), miss(8, 9, { topic: null, topicId: null }), miss(9, 6, { difficulty: 'DIFICIL' })];
  api
    .on('GET', '/simulations/classes', [])
    .on('GET', '/simulations/sim', { id: 'sim', title: 'Simulado de teste', createdAt: '2026-12-20T12:00:00.000Z', assessmentType: 'SIMULATION', dueAt: null, durationMinutes: null, isRealExam: false, className: null, sheetVersion: 1, canManage: false, items })
    .on('GET', '/simulations/sim/submission', {
      id: 'r', simulationId: 'sim', correct: 6, total: 12, submittedAt: '2026-12-20T13:00:00.000Z', startedAt: null, timeSpentMinutes: null, strategy: null,
      items: items.map((i) => ({ position: i.position, subject: i.subject, area: null, selectedPosition: 1, correctPosition: 1, isCorrect: true })),
      tri: { enemDay: null, average: null, areas: [{ area: 'MATEMATICA', label: 'Matemática', correct: 6, total: 12, score: 598, low: 530, high: 666, lowConfidence: false }], misses },
    });
  await page.goto('/app/simulados?id=sim');
  const card = page.getByRole('region', { name: 'Quanto custou cada erro' });
  await expect(card).toContainText('Uma questão que você errou era fácil');
  await expect(card.getByRole('listitem')).toHaveCount(5);
  await expect(card.getByRole('listitem').first()).toContainText('+24 pontos');
  await expect(card.getByRole('listitem').nth(3)).toContainText('em branco');
  // Sem assunto cadastrado não há o que praticar.
  await expect(card.getByRole('link')).toHaveCount(4);
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: info.outputPath('custo.png') });
  await card.getByRole('button', { name: 'Ver os 6 erros' }).click();
  await expect(card.getByRole('listitem')).toHaveCount(6);
});
