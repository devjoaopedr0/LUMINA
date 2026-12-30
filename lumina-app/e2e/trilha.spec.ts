import { test, expect, makeUser } from './mock-api';
import { newStudent } from './fixtures';

/** Trilhas (várias) no painel e filtros de várias opções no banco. As do cadastro ficam em cadastro.spec.ts. */
test.describe('campos de várias opções', () => {
  test('UECE, ITA e IME são trilhas, com as questões do banco', async ({ page, api }) => {
    api.on('GET', '/public/exam-coverage', [{ exam: 'UECE', questions: 691, years: [2026] }, { exam: 'ITA', questions: 411, years: [2026] }, { exam: 'IME', questions: 234, years: [2025] }]);
    await api.signIn({ studyTracks: [] });
    newStudent(api);
    api.on('PATCH', '/users/me/profile', ({ body }) => makeUser({ ...(body as object) }));
    await page.goto('/app');

    for (const name of ['UECE', 'ITA', 'IME']) await page.getByRole('checkbox', { name, exact: true }).check();
    await expect(page.getByText('691 questões da UECE no banco', { exact: false })).toBeVisible();
    await expect(page.getByText('411 questões do ITA no banco', { exact: false })).toBeVisible();
    await expect(page.getByText('234 questões do IME no banco', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Salvar trilhas' }).click();

    await expect(page.getByRole('heading', { name: 'Escolha suas trilhas' })).toHaveCount(0);
    expect(api.calls.find((c) => c.method === 'PATCH' && c.path === '/users/me/profile')?.body).toEqual({ studyTracks: ['UECE', 'ITA', 'IME'], studyTrackOther: null });
  });

  test('quem entrou sem trilha escolhe no painel, e o cartão some depois de salvar', async ({ page, api }) => {
    await api.signIn({ studyTracks: [] });
    newStudent(api);
    api.on('PATCH', '/users/me/profile', ({ body }) => makeUser({ ...(body as object) }));
    await page.goto('/app');

    await expect(page.getByRole('heading', { name: 'Escolha suas trilhas' })).toBeVisible();
    await page.getByRole('checkbox', { name: 'Fuvest (USP)' }).check();
    await page.getByRole('checkbox', { name: 'Unicamp' }).check();
    await expect(page.getByText('78 questões da Fuvest no banco', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Salvar trilhas' }).click();

    await expect(page.getByRole('heading', { name: 'Escolha suas trilhas' })).toHaveCount(0);
    expect(api.calls.find((c) => c.method === 'PATCH' && c.path === '/users/me/profile')?.body).toEqual({ studyTracks: ['FUVEST', 'UNICAMP'], studyTrackOther: null });
  });

  test('o banco abre nas provas das trilhas e filtra por várias dificuldades', async ({ page, api }) => {
    await api.signIn({ studyTracks: ['ENEM', 'FUVEST'] });
    newStudent(api);
    await page.goto('/app/questoes');

    const listed = () => api.calls.filter((c) => c.method === 'GET' && c.path === '/questions').map((c) => c.url ?? '');
    await expect.poll(() => api.calls.some((c) => c.method === 'GET' && c.path === '/questions')).toBe(true);

    await page.getByRole('button', { name: 'Dificuldade' }).click();
    await page.getByRole('option', { name: 'Fácil' }).click();
    await page.getByRole('option', { name: 'Difícil' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Dificuldade' })).toHaveText(/2 escolhidas/);
    await page.getByRole('button', { name: 'Aplicar filtros' }).click();

    await expect.poll(() => listed().some((u) => u.includes('difficulties=FACIL%2CDIFICIL') && u.includes('exams=ENEM%2CFUVEST'))).toBe(true);
    expect(listed()[0]).toContain('exams=ENEM%2CFUVEST');
  });

  test('prova nova publicada aparece sozinha no filtro e na trilha', async ({ page, api }) => {
    await api.signIn({ studyTracks: ['UNICAMP'] });
    newStudent(api);
    api.on('GET', '/public/exam-coverage', [{ exam: 'ENEM', questions: 93, years: [2024] }, { exam: 'UNICAMP', questions: 72, years: [2025] }]);
    await page.goto('/app/questoes');

    await expect.poll(() => api.calls.filter((c) => c.method === 'GET' && c.path === '/questions').map((c) => c.url)).toEqual([expect.stringContaining('exams=UNICAMP')]);
    await page.getByRole('button', { name: /Exame \/ vestibular/ }).click();
    await expect(page.getByRole('option', { name: 'UNICAMP (72)' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('listbox', { name: 'Exame / vestibular' }).getByRole('option')).toHaveText(['ENEM (93)', 'UNICAMP (72)']);
  });
});
