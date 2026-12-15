import { test, expect } from './mock-api';
import { activeSchedule, newStudent } from './fixtures';

/** Fase 2 do beta: primeiros passos e "Próximo passo" explicado no painel. */
test.describe('painel do aluno', () => {
  test('aluna nova vê os primeiros passos e o próximo passo com o motivo', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    await page.goto('/app');

    await expect(page.getByRole('heading', { name: 'Monte seu cronograma', level: 2 })).toBeVisible();
    await expect(page.getByText('Com ele, a Lumina sabe quanto tempo você tem')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Primeiros passos' })).toBeVisible();
    await expect(page.getByText('0 de 4 feitos.', { exact: false })).toBeVisible();
    // Sem atividade, nada de blocos vazios de desempenho.
    await expect(page.getByText('Progresso por matéria')).toHaveCount(0);
    await expect(page.getByText('aparecem aqui depois das primeiras atividades')).toBeVisible();

    await page.getByRole('link', { name: 'Montar cronograma' }).click();
    await expect(page).toHaveURL(/\/app\/cronograma/);

    const events = api.calls.filter((c) => c.method === 'POST' && c.path === '/events').map((c) => `${c.body?.name}:${c.body?.props?.step ?? ''}`);
    expect(events).toEqual(expect.arrayContaining(['next_step_shown:schedule', 'onboarding_started:', 'next_step_clicked:schedule']));
    // Sem nada de texto livre nos marcos.
    for (const call of api.calls.filter((c) => c.path === '/events')) expect(Object.keys(call.body?.props ?? {}).every((k) => k === 'step' || k === 'page')).toBe(true);
  });

  test('ocultar os primeiros passos registra que pulou e não volta a mostrar', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    await page.goto('/app');
    await page.getByRole('button', { name: 'Ocultar primeiros passos' }).click();
    await expect(page.getByRole('heading', { name: 'Primeiros passos' })).toHaveCount(0);
    await expect.poll(() => api.calls.some((c) => c.path === '/events' && c.body?.name === 'onboarding_skipped')).toBe(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Monte seu cronograma', level: 2 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Primeiros passos' })).toHaveCount(0);
  });

  test('assunto fraco vira reforço com o motivo e o banco filtrado', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    api
      .on('GET', '/study/daily', { session: { id: 's1', date: '2026-12-15', tasks: [] }, schedule: activeSchedule() })
      .on('GET', '/study/diagnostic', { recommended: false, areas: [] })
      .on('GET', '/users/me/questions/performance', { summary: { totalAttempts: 12, correct: 7, accuracy: 58 }, bySubject: [], byTopic: [] })
      .on('GET', '/users/me/topic-mastery', [
        { id: 'm1', subjectId: 'sub-mat', subject: 'Matemática', topicId: 'top-fun', topic: 'Funções do 1º grau', masteryScore: 30, attempts: 6, correctAttempts: 2, correctStreak: 0, status: 'PRECISA_REFORCO', lastStudiedAt: null, nextReviewAt: null, due: false },
        { id: 'm2', subjectId: 'sub-mat', subject: 'Matemática', topicId: 'top-por', topic: 'Porcentagem', masteryScore: 90, attempts: 6, correctAttempts: 5, correctStreak: 3, status: 'DOMINADO', lastStudiedAt: null, nextReviewAt: null, due: false },
      ]);
    await page.goto('/app');

    await expect(page.getByRole('heading', { name: 'Reforce Funções do 1º grau', level: 2 })).toBeVisible();
    await expect(page.getByText('Você acertou 2 de 6 questões de Funções do 1º grau (Matemática).', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Praticar este assunto' })).toHaveAttribute('href', '/app/questoes?subjectId=sub-mat&topicId=top-fun');
    // Cronograma feito, diagnóstico dispensado e questões respondidas: a lista de primeiros passos some.
    await expect(page.getByRole('heading', { name: 'Primeiros passos' })).toHaveCount(0);
  });

  test('sem os dados do dia, avisa em vez de recomendar no escuro', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    api
      .on('GET', '/study/daily', { status: 500, body: { message: 'Erro interno do servidor.' } })
      .on('GET', '/users/me/questions/performance', { status: 500, body: { message: 'Erro interno do servidor.' } });
    await page.goto('/app');
    await expect(page.getByRole('alert').filter({ hasText: 'não dá para recomendar o próximo passo' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Monte seu cronograma', level: 2 })).toHaveCount(0);
  });
});
