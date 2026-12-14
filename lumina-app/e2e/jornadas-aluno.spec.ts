import { newStudent, question, questionBank } from './fixtures';
import { expect, test } from './mock-api';

test.describe('jornadas da aluna', () => {
  test('aluna nova vê o dia livre e chega à criação do cronograma', async ({ page, api }) => {
    await api.signIn();
    newStudent(api);
    await page.goto('/app');
    await expect(page.getByText('Seu dia ainda está livre')).toBeVisible();
    await page.getByRole('link', { name: 'Criar cronograma' }).click();
    await expect(page).toHaveURL(/\/app\/cronograma/);
  });

  test('responde uma questão do banco e vê que acertou', async ({ page, api }) => {
    await api.signIn();
    questionBank(api);
    api.on('POST', `/questions/${question().id}/attempt`, ({ body }) => ({
      attemptId: '30000000-0000-4000-8000-000000000001',
      isCorrect: body?.selectedPosition === 2,
      selectedPosition: body?.selectedPosition ?? null,
      correctPosition: 2,
      explanations: [],
      stats: null,
      errorNotebook: null,
    }));

    await page.goto('/app/questoes');
    await expect(page.getByText('Qual é o novo preço?')).toBeVisible();
    await page.getByRole('button', { name: /R\$ 180,00/ }).click();
    await page.getByRole('button', { name: 'Responder', exact: true }).click();

    await expect(page.getByText('Acertou!')).toBeVisible();
    const attempt = api.calls.find((c) => c.method === 'POST' && c.path.endsWith('/attempt'));
    expect(attempt?.body).toMatchObject({ selectedPosition: 2 });
  });

  test('quando erra, a tela mostra a alternativa correta', async ({ page, api }) => {
    await api.signIn();
    questionBank(api);
    api.on('POST', `/questions/${question().id}/attempt`, { isCorrect: false, selectedPosition: 1, correctPosition: 2, explanations: [], stats: null, errorNotebook: null });

    await page.goto('/app/questoes');
    await page.getByRole('button', { name: /R\$ 170,00/ }).click();
    await page.getByRole('button', { name: 'Responder', exact: true }).click();
    await expect(page.getByText('Errou — a alternativa correta é a B.')).toBeVisible();
  });
});
