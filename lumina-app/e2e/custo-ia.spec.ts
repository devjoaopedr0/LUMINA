import { test, expect } from './mock-api';
import { shell } from './fixtures';

const slice = (operations: number, calls: number, failedCalls: number, costUsd: number) => ({
  operations, calls, failedCalls, emptyCalls: 0, users: 2, inputTokens: calls * 9000, outputTokens: calls * 1800, costUsd, costBrl: costUsd * 5.5,
  costPerCallUsd: costUsd / calls, costPerOperationUsd: costUsd / operations, costPerUserUsd: costUsd / 2,
});

const REPORT = {
  days: 30,
  usdToBrl: 5.5,
  totals: slice(60, 150, 4, 1.2),
  categories: [
    { category: 'STUDENT', label: 'Alunos', ...slice(40, 100, 3, 0.8) },
    { category: 'ADMIN', label: 'Administração', ...slice(15, 40, 1, 0.3) },
    { category: 'INSTITUTIONAL', label: 'Instituições e equipe', ...slice(5, 10, 0, 0.1) },
  ],
  byFeature: [
    { feature: 'ESSAY_GRADING', label: 'Correção de redação', ...slice(10, 100, 3, 0.8), byCategory: [{ category: 'STUDENT', ...slice(10, 100, 3, 0.8) }] },
    { feature: 'EXAM_IMPORT', label: 'Importação de provas em PDF', ...slice(15, 40, 1, 0.3), byCategory: [{ category: 'ADMIN', ...slice(15, 40, 1, 0.3) }] },
  ],
  byModel: [{ provider: 'gemini', model: 'gemini-3.5-flash-lite', priced: true, ...slice(60, 150, 4, 1.2) }],
  students: { active: 2, costUsd: 0.8, averageUsd: 0.4, medianUsd: 0.4, p90Usd: 0.6, maxUsd: 0.6, monthlyAverageBrl: 2.2 },
  otherCostUsd: 0.4,
  unpricedModels: ['modelo-novo'],
  unknownCost: { operations: 1, calls: 2, inputTokens: 1000, outputTokens: 200 },
  history: [
    { date: '2026-12-28', ...slice(35, 90, 3, 0.7) },
    { date: '2026-12-27', ...slice(25, 60, 1, 0.5) },
  ],
};

test('a administração vê o custo da IA por categoria, função e dia', async ({ page, api }) => {
  shell(api);
  api.on('GET', '/ai/usage', REPORT);
  await api.signIn({ accountType: 'ADMIN' });
  await page.goto('/app/custos-ia');

  await expect(page.getByRole('heading', { name: 'Por categoria' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Instituições e equipe/ })).toContainText('R$ 0,55');
  await expect(page.getByRole('row', { name: /Correção de redação/ })).toContainText('Alunos: R$ 4,40 (10 op)');
  await expect(page.getByRole('row', { name: /28\/12/ })).toContainText('R$ 3,85');
  await expect(page.getByText(/Sem preço cadastrado: modelo-novo/)).toBeVisible();
  // As tabelas rolam dentro delas: a página não pode rolar para o lado no celular.
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
