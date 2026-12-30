import type { Locator } from '@playwright/test';
import { newStudent } from './fixtures';
import { expect, test } from './mock-api';

/** O botão "Feedback" flutua sobre a tela: não pode cobrir o menu nem a LuminIA. */
async function expectApart(a: Locator, b: Locator) {
  const [boxA, boxB] = await Promise.all([a.boundingBox(), b.boundingBox()]);
  if (!boxA || !boxB) throw new Error('um dos elementos não está na tela');
  const overlap = boxA.x < boxB.x + boxB.width && boxB.x < boxA.x + boxA.width && boxA.y < boxB.y + boxB.height && boxB.y < boxA.y + boxA.height;
  expect(overlap, 'os elementos se sobrepõem').toBe(false);
}

test.describe('posição do botão de feedback', () => {
  test('no painel, "Sair da conta" recebe o clique e sai', async ({ page, api, isMobile }) => {
    await api.signIn();
    newStudent(api);
    api.on('POST', '/auth/logout', {});
    await page.goto('/app');
    await expect(page.getByRole('button', { name: 'Enviar feedback' })).toBeVisible();

    if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
    // Clique no ponto onde o Feedback ficava, sobre o ícone, e não só no centro.
    await page.getByRole('button', { name: 'Sair da conta' }).click({ position: { x: 24, y: 20 } });

    await expect(page).not.toHaveURL(/\/app/);
    await expect(page.getByRole('dialog', { name: 'Enviar feedback' })).toHaveCount(0);
  });

  test('não encosta na LuminIA, fechado ou aberto', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    await page.goto('/app');
    const luminia = page.getByRole('button', { name: 'Abrir conversa com a LuminIA' });
    const button = page.getByRole('button', { name: 'Enviar feedback' });
    await expect(luminia).toBeVisible();
    await expect(button).toBeVisible();
    await expectApart(button, luminia);

    await button.click();
    await expectApart(page.getByRole('dialog', { name: 'Enviar feedback' }), luminia);
  });
});
