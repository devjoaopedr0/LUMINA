import { question, questionBank } from './fixtures';
import { expect, test } from './mock-api';

const enemStats = {
  year: 2025, participants: 3270513, correctPercent: 41.2,
  alternatives: [35.1, 41.2, 12.4, 6.6, 4.1].map((percent, i) => ({ position: i + 1, percent })),
  topWrong: { position: 1, percent: 35.1 },
  bands: [{ label: 'Até 499', correctPercent: 22.4 }, { label: '500 a 599', correctPercent: 41 }, { label: '600 a 699', correctPercent: 68.3 }, { label: '700 ou mais', correctPercent: null }],
};
const wrong = { isCorrect: false, selectedPosition: 1, correctPosition: 2, explanations: [], stats: null, errorNotebook: null };

test('depois de responder, mostra como foi no ENEM', async ({ page, api }, info) => {
  await api.signIn();
  questionBank(api);
  api.on('POST', `/questions/${question().id}/attempt`, { ...wrong, enemStats });
  await page.goto('/app/questoes');
  const card = page.getByRole('region', { name: 'Como foi no ENEM' });
  await expect(page.getByText('Qual é o novo preço?')).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.getByRole('button', { name: /R\$ 170,00/ }).click();
  await page.getByRole('button', { name: 'Responder', exact: true }).click();
  await expect(card).toContainText('Você marcou a A, o erro mais comum: 35% fizeram o mesmo.');
  await expect(card.getByRole('listitem')).toHaveCount(5);
  await expect(card.getByRole('listitem').nth(1)).toContainText('41%');
  await expect(card.getByRole('listitem').nth(1)).toContainText('correta');
  await expect(card).toContainText('poucos dados');
  await expect(card).toContainText('3.270.513 participantes');
  await card.screenshot({ path: info.outputPath('enem.png') });
});

test('questão sem dados do Inep não mostra o quadro', async ({ page, api }) => {
  await api.signIn();
  questionBank(api);
  api.on('POST', `/questions/${question().id}/attempt`, { ...wrong, enemStats: null });
  await page.goto('/app/questoes');
  await page.getByRole('button', { name: /R\$ 170,00/ }).click();
  await page.getByRole('button', { name: 'Responder', exact: true }).click();
  await expect(page.getByText('Errou — a alternativa correta é a B.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Como foi no ENEM' })).toHaveCount(0);
});
