import type { Page } from '@playwright/test';
import { newStudent, noSchedule, questionBank } from './fixtures';
import { expect, test } from './mock-api';

/** Nada da página pode passar da largura da tela (rolagem para o lado). */
async function expectNoSideScroll(page: Page) {
  const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll, 'a página rola para o lado').toBeLessThanOrEqual(client);
}

async function expectApart(page: Page, a: string, b: string) {
  const [boxA, boxB] = await Promise.all([page.getByRole('button', { name: a, exact: true }).boundingBox(), page.getByRole('button', { name: b, exact: true }).boundingBox()]);
  expect(boxA && boxB).toBeTruthy();
  const overlap = boxA!.x < boxB!.x + boxB!.width && boxB!.x < boxA!.x + boxA!.width && boxA!.y < boxB!.y + boxB!.height && boxB!.y < boxA!.y + boxA!.height;
  expect(overlap, `"${a}" e "${b}" se sobrepõem`).toBe(false);
}

test.describe('telas no celular', () => {
  test('modelos nota mil saíram do menu, e o endereço antigo leva às redações', async ({ page, api, isMobile }) => {
    await api.signIn();
    newStudent(api);
    await page.goto('/app');
    if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
    await expect(page.getByRole('link', { name: 'Provas anteriores' }).first()).toBeAttached();
    await expect(page.getByRole('link', { name: /modelos nota/i })).toHaveCount(0);
    await page.goto('/app/redacoes/modelos');
    await expect(page).toHaveURL(/\/app\/redacoes$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('painel da aluna nova cabe na tela', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    await page.goto('/app');
    await expect(page.getByText('Seu dia ainda está livre')).toBeVisible();
    await expectNoSideScroll(page);
  });

  test('banco de questões: o sino não cobre o "Sair"', async ({ page, api }) => {
    await api.signIn();
    questionBank(api);
    await page.goto('/app/questoes');
    await expect(page.getByText('Qual é o novo preço?')).toBeVisible();
    await expectApart(page, 'Sair', 'Notificações');
    await expectNoSideScroll(page);
  });

  test('cronograma novo: passos cabem na tela e o sino não cobre o "Sair"', async ({ page, api }) => {
    await api.signIn();
    noSchedule(api);
    await page.goto('/app/cronograma');
    await expect(page.getByText('Quando você pode estudar')).toBeVisible();
    await expectApart(page, 'Sair', 'Notificações');
    await expectNoSideScroll(page);
  });

  test('no celular, a LuminIA é só o ícone', async ({ page, api, isMobile }) => {
    await api.signIn();
    newStudent(api);
    await page.goto('/app');
    const button = page.getByRole('button', { name: 'Abrir conversa com a LuminIA' });
    await expect(button).toBeVisible();
    if (isMobile) await expect(page.getByText('Fale com a LuminIA')).toBeHidden();
    else await expect(page.getByText('Fale com a LuminIA')).toBeVisible();
  });
});
