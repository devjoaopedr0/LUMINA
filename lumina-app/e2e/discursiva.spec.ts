import { questionBank, question } from './fixtures';
import { expect, test } from './mock-api';

const MAE = '40000000-0000-4000-8000-000000000001';
const ITEM = '40000000-0000-4000-8000-000000000002';
const ESPERADA = 'A distância é $d = \\frac{v^2}{2a}$.\n\n| Grandeza | Valor |\n|---|---|\n| v | 20 m/s |';

const item = (over: object = {}) =>
  question({ id: ITEM, type: 'DISCURSIVE', typeLabel: 'Discursiva', partLabel: 'a', stem: 'Calcule a distância de frenagem.', alternatives: [], assets: [], format: { kind: 'DISCURSIVE' }, explanation: null, ...over });

const pendente = { attemptId: 't-1', type: 'DISCURSIVE', isCorrect: false, score: null, selectedPosition: null, correctPosition: null, expected: { expected: ESPERADA, rubric: 'Usar **Torricelli** vale metade.' }, needsSelfAssessment: true, stats: null, errorNotebook: null };

test.describe('questão discursiva', () => {
  test('responde o item, vê a resposta formatada e se avalia', async ({ page, api }) => {
    await api.signIn();
    questionBank(api);
    const mae = question({ id: MAE, type: 'COMPOSITE', typeLabel: 'Questão com subitens', stem: 'Um carro freia até parar.', alternatives: [], assets: [], parts: [item()] });
    api.on('GET', '/questions', { items: [mae], data: [mae], total: 1, page: 1, limit: 10, totalPages: 1 });
    api.on('POST', `/questions/${ITEM}/attempt`, pendente);
    api.on('PATCH', `/questions/${ITEM}/attempts/t-1/self-assessment`, ({ body }) => ({ ...pendente, score: body.score, needsSelfAssessment: false }));

    await page.goto('/app/questoes');
    await expect(page.getByText('Um carro freia até parar.')).toBeVisible();
    await expect(page.getByText('Resposta esperada', { exact: true })).toHaveCount(0);
    await page.getByLabel('Sua resposta').fill('Usei Torricelli.');
    await page.getByRole('button', { name: 'Responder', exact: true }).click();

    // Fórmula e tabela desenhadas, sem o código à mostra.
    await expect(page.getByText('Resposta esperada', { exact: true })).toBeVisible();
    await expect(page.locator('.katex').first()).toBeVisible();
    await expect(page.getByRole('cell', { name: '20 m/s' })).toBeVisible();
    await expect(page.getByText('Critérios de correção')).toBeVisible();
    await expect(page.locator('strong', { hasText: 'Torricelli' })).toBeVisible();

    await page.getByRole('button', { name: 'Acertei em parte' }).click();
    await expect(page.getByText('Você marcou: acertei em parte.')).toBeVisible();
    expect(api.calls.find((c) => c.path.endsWith('/self-assessment'))?.body).toEqual({ score: 0.5 });
  });

  test('no caderno de erros, o item traz o texto-base e o campo de resposta', async ({ page, api }) => {
    await api.signIn();
    const agora = '2026-12-20T12:00:00.000Z';
    const entrada = { questionId: ITEM, subject: 'Física', topic: 'Cinemática', difficulty: 'MEDIA', exam: 'UNICAMP', year: 2026, examNumber: 1, stem: 'Item a: Calcule a distância de frenagem.', reason: null, notes: null, status: 'ABERTA', wrongAttempts: 1, correctStreak: 0, evolution: 'E', reviewScheduledAt: null, due: true, firstWrongAt: agora, lastWrongAt: agora, resolvedAt: null };
    api.on('GET', '/users/me/error-notebook', { items: [entrada], total: 1, page: 1, totalPages: 1, limit: 20 });
    api.on('GET', '/users/me/error-notebook/summary', { total: 1, open: 1, mastered: 0, dueToday: 1, withoutReason: 1, bySubject: [], byTopic: [], byReason: [] });
    api.on('GET', `/questions/${ITEM}`, item({ parent: { id: MAE, stem: 'Um carro freia até parar.', assets: [] } }));

    await page.goto('/app/caderno-de-erros');
    await expect(page.getByText('Item a: Calcule a distância de frenagem.')).toBeVisible();
    await page.getByRole('button', { name: /Refazer|Rever|Tentar/ }).first().click();
    const area = page.locator('[data-notebook-resolution]');
    await expect(area.getByText('Um carro freia até parar.')).toBeVisible();
    await expect(area.getByLabel('Sua resposta')).toBeVisible();
    await expect(area.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  });
});
