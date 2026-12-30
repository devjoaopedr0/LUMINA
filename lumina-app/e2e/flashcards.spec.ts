import { shell, SUBJECT } from './fixtures';
import type { Page } from '@playwright/test';
import { API, expect, test, type MockApi } from './mock-api';

const now = '2026-12-10T12:00:00.000Z';
const QUESTION_ID = '20000000-0000-4000-8000-000000000009';
const ASSET_ID = '30000000-0000-4000-8000-000000000001';

function card(id: string, over: Record<string, unknown> = {}) {
  return {
    id, source: 'MANUAL', front: 'O que é entropia?', back: 'Medida da desordem de um sistema.',
    subjectId: null, subject: null, topicId: null, topic: null, sourceQuestionId: null,
    reviewCount: 0, correctCount: 0, accuracy: null, streak: 0, intervalDays: 0, easeFactor: 2.5,
    nextReviewAt: now, lastReviewedAt: null, due: true, createdAt: now, updatedAt: now, ...over,
  };
}

const CARDS = [
  card('c1', { subject: 'Matemática', topic: 'Funções', front: 'Quais são as raízes de $ax^2 + bx + c = 0$?', back: 'Pela fórmula de Bhaskara:\n\n$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$\n\nSe o discriminante for negativo, não há raiz real.' }),
  card('c2'),
  card('c3', {
    source: 'ERROR_NOTEBOOK', subject: 'Geografia', topic: 'Clima', sourceQuestionId: QUESTION_ID,
    front: `Observe o gráfico.\n\n![Gráfico de chuvas](asset:${ASSET_ID})\n\n${'O texto-base descreve o regime de chuvas da região. '.repeat(25)}\n\n${'semespaço'.repeat(30)}`,
    back: `$$${Array.from({ length: 40 }, (_, i) => `x_{${i}}`).join(' + ')}$$\n\nAlternativa B.`,
  }),
  card('c4', { subject: 'Português', source: 'AI', front: 'O que é uma metáfora?' }),
  card('c5', { subject: 'Biologia', front: 'Qual é a função da mitocôndria?', due: false, nextReviewAt: '2099-01-01T00:00:00.000Z', reviewCount: 3, correctCount: 3, accuracy: 100 }),
];

async function flashcards(page: Page, api: MockApi) {
  shell(api);
  api
    .on('GET', '/flashcards', CARDS)
    .on('GET', '/flashcards/summary', { total: 5, due: 4, newCards: 4, totalReviews: 3, rememberedReviews: 3, accuracy: 100, reviewedToday: 0 })
    .on('GET', '/subjects', [SUBJECT])
    .on('POST', '/flashcards/c1/review', { ...CARDS[0], due: false, reviewCount: 1, correctCount: 1, accuracy: 100, nextReviewAt: '2099-01-01T00:00:00.000Z' });
  // Imagem da questão: a API simulada só devolve JSON, então esta rota vem à parte.
  await page.route(`${API}/questions/${QUESTION_ID}/assets/${ASSET_ID}`, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': 'http://localhost:5190', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'authorization' },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="700"><rect width="1600" height="700" fill="#cde"/><path d="M100 600L500 200L900 450L1500 100" stroke="#135" stroke-width="20" fill="none"/></svg>',
    }));
}

test('revisa um post-it só pelo teclado, da pergunta à nota', async ({ page, api }) => {
  await api.signIn();
  await flashcards(page, api);
  await page.goto('/app/flashcards');

  const note = page.locator('#flashcard-c1');
  await expect(note).toHaveAttribute('data-cor', 'AZUL');
  await expect(page.locator('#flashcard-c2')).toHaveAttribute('data-cor', 'AMARELO');
  await expect(page.getByText('Pela fórmula de Bhaskara:')).toHaveCount(0);

  await note.getByRole('button', { name: 'Revisar' }).press('Enter');
  await expect(note).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(note.getByRole('button', { name: 'Mostrar resposta' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(note.getByText('Pela fórmula de Bhaskara:')).toBeVisible();
  await expect(note.getByText('Quais são as raízes de')).toBeVisible();

  await note.getByRole('group', { name: 'Como foi lembrar?' }).getByRole('button', { name: 'Lembrei', exact: true }).press('Enter');
  await expect(page.getByText(/Revisão registrada/)).toBeVisible();
  await expect(note).toBeFocused();
  expect(api.calls.find((c) => c.path === '/flashcards/c1/review')?.body).toMatchObject({ rating: 'GOOD' });
});

test('texto longo, imagem e fórmula larga ficam dentro do papel', async ({ page, api }) => {
  await api.signIn();
  await flashcards(page, api);
  await page.goto('/app/flashcards');
  const note = page.locator('#flashcard-c3');
  // No celular a página larga demais encolhe a tela toda: a medida que vale é a do aparelho.
  const screen = page.viewportSize()!.width;
  const overflow = () =>
    note.evaluate((el, width) => ({
      page: Math.max(0, document.documentElement.scrollWidth - width),
      note: el.scrollWidth - el.clientWidth,
    }), screen);

  await expect(note.getByText(/Observe o gráfico/)).toBeVisible();
  expect(await overflow()).toEqual({ page: 0, note: 0 });

  await note.getByRole('button', { name: 'Revisar' }).click();
  await expect(note.getByRole('img', { name: 'Gráfico de chuvas' })).toBeVisible();
  expect(await overflow()).toEqual({ page: 0, note: 0 });

  await note.getByRole('button', { name: 'Mostrar resposta' }).click();
  await expect(note.getByText('Alternativa B.')).toBeInViewport();
  await expect.poll(overflow).toEqual({ page: 0, note: 0 });
});

test('sem animação para quem pede menos movimento', async ({ page, api }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await api.signIn();
  await flashcards(page, api);
  await page.goto('/app/flashcards');
  const note = page.locator('#flashcard-c2');
  await note.getByRole('button', { name: 'Revisar' }).click();
  await note.getByRole('button', { name: 'Mostrar resposta' }).click();
  await expect(note.getByText('Medida da desordem de um sistema.')).toBeVisible();
  expect(await note.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});
