import { expect, makeUser, test } from './mock-api';

test.describe('acesso', () => {
  test('sem login, o app manda para a tela de entrada', async ({ page, api }) => {
    await page.goto('/app');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
    expect(api.calls.some((c) => c.path === '/auth/me')).toBe(false);
  });

  test('aluna entra com e-mail e senha e chega ao painel', async ({ page, api }) => {
    const user = makeUser();
    api.on('POST', '/auth/login', ({ body }) =>
      body?.email === 'aluna@e2e.test' && body?.password === 'senha-e2e'
        ? { accessToken: 'token-e2e', user }
        : { status: 401, body: { message: 'E-mail ou senha incorretos.' } },
    );
    api.on('GET', '/auth/me', user);

    await page.goto('/login');
    await page.getByLabel('E-mail').fill('aluna@e2e.test');
    await page.getByLabel('Senha', { exact: true }).fill('senha-e2e');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page).toHaveURL(/\/app/);
    await expect(page.getByText('Marina').first()).toBeVisible();
  });

  test('senha errada mostra o erro e continua no login', async ({ page, api }) => {
    api.on('POST', '/auth/login', { status: 401, body: { message: 'E-mail ou senha incorretos.' } });
    await page.goto('/login');
    await page.getByLabel('E-mail').fill('aluna@e2e.test');
    await page.getByLabel('Senha', { exact: true }).fill('errada');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});
