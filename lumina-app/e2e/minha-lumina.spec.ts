import type { Page } from '@playwright/test';
import { test, expect, type MockApi } from './mock-api';
import { newStudent, questionBank, shell } from './fixtures';

const mastery = (subject: string, status: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `${subject}${i}`, subjectId: subject, subject, topicId: `${subject}${i}`, topic: `${subject} ${i}`, masteryScore: 80, attempts: 6, correctAttempts: 5, correctStreak: 3, status, lastStudiedAt: null, nextReviewAt: null, due: false }));

/** Conta simulada: guarda o que o app envia, como a API. */
function account(api: MockApi, initial: Record<string, unknown> = {}) {
  const state = { data: initial };
  api
    .on('GET', '/users/me/preferences', () => state.data)
    .on('PATCH', '/users/me/preferences', ({ body }) => (state.data = { ...state.data, ...body }));
  return state;
}

function activeStudent(api: MockApi) {
  newStudent(api);
  api
    .on('GET', '/users/me/questions/performance', { summary: { totalAttempts: 30, correct: 20, accuracy: 67 }, bySubject: [{ subject: 'Matemática', totalAttempts: 20, correct: 15, accuracy: 75 }], byTopic: [] })
    .on('GET', '/users/me/topic-mastery', [...mastery('Matemática', 'DOMINADO', 5), ...mastery('História', 'PRATICANDO', 2)]);
}

const isDark = (page: Page) => page.evaluate(() => document.documentElement.classList.contains('dark'));

test.describe('Minha LUMINA', () => {
  test('tema, cor e letra valem na hora, ficam na conta e voltam ao recarregar', async ({ page, api }) => {
    await api.signIn();
    activeStudent(api);
    const state = account(api);
    await page.goto('/app/minha-lumina');
    await page.getByRole('button', { name: 'Escuro' }).click();
    await page.getByRole('button', { name: 'Azul' }).click();
    await page.getByRole('button', { name: 'Grande', exact: true }).click();
    expect(await isDark(page)).toBe(true);
    await expect(page.getByText('Salvo na sua conta.')).toBeVisible();
    expect(state.data).toEqual({ theme: 'DARK', accent: 'AZUL', textSize: 'GRANDE' });

    // Outro aparelho: sem nada guardado no navegador, vem da conta.
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lumina:')).forEach((k) => localStorage.removeItem(k)));
    await page.reload();
    await expect(page.getByRole('button', { name: 'Azul' })).toHaveAttribute('aria-pressed', 'true');
    expect(await isDark(page)).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('18px');
  });

  test('sem a API, guarda no aparelho e envia quando ela volta', async ({ page, api }) => {
    await api.signIn();
    activeStudent(api);
    api.on('GET', '/users/me/preferences', { status: 503, body: { message: 'indisponível' } }).on('PATCH', '/users/me/preferences', { status: 503, body: { message: 'indisponível' } });
    await page.goto('/app/minha-lumina');
    await page.getByRole('button', { name: 'Escuro' }).click();
    await expect(page.getByText('Salvo só neste aparelho.', { exact: false })).toBeVisible();

    const state = account(api, { theme: 'LIGHT', accent: 'ROSA' });
    await page.reload();
    await expect.poll(() => state.data).toEqual({ theme: 'DARK', accent: 'ROSA' });
    expect(await isDark(page)).toBe(true);
  });

  test('favoritas vão para o topo do menu e o resto fica recolhido', async ({ page, api }) => {
    await api.signIn();
    activeStudent(api);
    const state = account(api);
    await page.goto('/app/minha-lumina');
    await page.getByRole('button', { name: 'Flashcards' }).click();
    await page.getByRole('button', { name: 'Simulados' }).click();
    await expect.poll(() => state.data).toEqual({ favorites: ['/app/flashcards', '/app/simulados'] });
    await page.getByRole('link', { name: 'Voltar à visão geral' }).click();
    await expect(page.getByRole('heading', { name: /Olá, Marina/ })).toBeVisible();
    const openMenu = page.getByRole('button', { name: 'Abrir menu' });
    if (await openMenu.isVisible()) await openMenu.click();
    const menu = page.getByRole('navigation', { name: 'Navegação principal' });
    await expect(menu.getByText('Favoritas', { exact: true })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Flashcards' })).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Cronograma' })).toHaveCount(0);
    await menu.getByRole('button', { name: /Outras ferramentas/ }).click();
    await expect(menu.getByRole('link', { name: 'Cronograma' })).toBeVisible();
    await menu.getByRole('button', { name: 'Tirar das favoritas: Flashcards' }).click();
    await expect.poll(() => state.data).toEqual({ favorites: ['/app/simulados'] });
  });

  test('painel na ordem escolhida, com personagem aceso pelo domínio', async ({ page, api }) => {
    await api.signIn();
    activeStudent(api);
    const state = account(api);
    await page.goto('/app/minha-lumina');
    await page.getByRole('button', { name: 'Farol' }).click();
    await page.getByLabel('Nome do personagem').fill('Faroleiro');
    await page.getByRole('button', { name: 'Salvar nome' }).click();
    await page.getByRole('checkbox', { name: /Resumo do dia/ }).uncheck();
    await page.getByRole('button', { name: 'Subir Seu personagem' }).click();
    await expect.poll(() => (state.data as { companion?: unknown }).companion).toEqual({ kind: 'FAROL', name: 'Faroleiro' });
    await page.getByRole('link', { name: 'Voltar à visão geral' }).click();

    // 5 dominados (10) + 2 em prática (2) = 12 pontos: fase Chama.
    await expect(page.getByRole('heading', { name: 'Faroleiro · fase Chama' })).toBeVisible();
    await expect(page.getByText('Faltam 18 pontos de luz', { exact: false })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Resumo de desempenho' })).toHaveCount(0);
    const titles = await page.locator('main h2').allTextContents();
    expect(titles.findIndex((t) => t.includes('Faroleiro'))).toBeLessThan(titles.indexOf('Plano de hoje'));
  });

  test('professor personaliza aparência e menu, sem painel nem personagem', async ({ page, api }) => {
    await api.signIn({ accountType: 'TEACHER' });
    shell(api);
    account(api);
    await page.goto('/app/minha-lumina');
    await expect(page.getByRole('heading', { name: 'Aparência' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Seu personagem' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Seu painel' })).toHaveCount(0);
  });

  test('no tema escuro, a lista aberta de um filtro continua legível', async ({ page, api }) => {
    await api.signIn();
    activeStudent(api);
    account(api, { theme: 'DARK' });
    questionBank(api);
    await page.goto('/app/questoes');
    await expect.poll(() => isDark(page)).toBe(true);
    await expect(page.locator('select option').first()).toBeAttached();
    // O navegador desenha a lista fora da página: o que dá para conferir são as cores dela.
    const colors = await page.locator('select option:enabled').evaluateAll((all) => [...new Set(all.map((o) => `${getComputedStyle(o).color} em ${getComputedStyle(o).backgroundColor}`))]);
    expect(colors).toEqual(['rgb(238, 241, 246) em rgb(24, 29, 39)']);
  });

  test('sair da conta volta ao tema claro', async ({ page, api }) => {
    await api.signIn();
    activeStudent(api);
    account(api, { theme: 'DARK' });
    api.on('POST', '/auth/logout', { ok: true });
    questionBank(api);
    await page.goto('/app/questoes');
    await expect.poll(() => isDark(page)).toBe(true);
    await page.getByRole('button', { name: 'Sair' }).click();
    await expect(page).toHaveURL(/login/);
    expect(await isDark(page)).toBe(false);
  });
});
