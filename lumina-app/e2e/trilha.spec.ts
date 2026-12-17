import { test, expect, makeUser } from './mock-api';
import { newStudent } from './fixtures';

/** Trilha de estudo: escolhida no cadastro (ou no painel, para quem entrou pelo Google). */
test.describe('trilha de estudo', () => {
  test('o cadastro do aluno pede a trilha e manda junto com a conta', async ({ page, api }) => {
    api.on('POST', '/auth/register', { accessToken: 'token-e2e', refreshToken: 'refresh-e2e', user: makeUser({ emailVerified: false, studyTrack: 'OUTRO', studyTrackOther: 'ESA' }) });
    await page.goto('/signup');
    await page.getByRole('button', { name: /Sou aluno/ }).click();

    await expect(page.getByText('Qual vestibular você quer trilhar agora?')).toBeVisible();
    await expect(page.getByText('Questões da Unicamp no banco em breve.', { exact: false })).toBeVisible();

    await page.getByLabel('Nome', { exact: true }).fill('Marina');
    await page.getByLabel('Sobrenome').fill('Teste');
    await page.getByLabel('Nome de usuário').fill('marina.teste');
    await page.getByLabel('E-mail', { exact: true }).fill('marina@e2e.test');
    await page.getByLabel('Confirmar e-mail').fill('marina@e2e.test');
    await page.getByLabel('Senha', { exact: true }).fill('SenhaForte123');
    await page.getByLabel('Confirmar senha').fill('SenhaForte123');
    await page.getByRole('checkbox').check();

    // Sem trilha, não cria.
    await page.getByRole('button', { name: 'Criar minha conta' }).click();
    await expect(page.getByText('Escolha o vestibular que você quer trilhar agora.')).toBeVisible();

    await page.getByRole('radio', { name: /Outro vestibular ou concurso/ }).check();
    await page.getByLabel(/Qual\?/).fill('ESA');
    await page.getByRole('button', { name: 'Criar minha conta' }).click();

    await expect.poll(() => api.calls.find((c) => c.method === 'POST' && c.path === '/auth/register')?.body).toMatchObject({ studyTrack: 'OUTRO', studyTrackOther: 'ESA', accountType: 'STUDENT_INDEPENDENT' });
  });

  test('quem entrou sem trilha escolhe no painel, e o cartão some depois de salvar', async ({ page, api }) => {
    await api.signIn({ studyTrack: null });
    newStudent(api);
    api.on('PATCH', '/users/me/profile', ({ body }) => makeUser({ ...(body as object) }));
    await page.goto('/app');

    await expect(page.getByRole('heading', { name: 'Escolha sua trilha' })).toBeVisible();
    await page.getByRole('radio', { name: 'Fuvest (USP)' }).check();
    await expect(page.getByText('Questões da Fuvest no banco', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Salvar trilha' }).click();

    await expect(page.getByRole('heading', { name: 'Escolha sua trilha' })).toHaveCount(0);
    expect(api.calls.find((c) => c.method === 'PATCH' && c.path === '/users/me/profile')?.body).toEqual({ studyTrack: 'FUVEST', studyTrackOther: null });
  });
});
