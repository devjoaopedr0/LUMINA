import { expect, test, type MockApi } from './mock-api';

const ID = '00000000-0000-4000-8000-0000000000e1';
const competencies = ['C1', 'C2', 'C3', 'C4', 'C5'].map((competency) => ({
  competency, score: 120, level: 'Nível de teste.', justification: 'Justificativa de teste.', strengths: [], problems: [], evidence: [], citations: [],
}));

function mockEssay(api: MockApi, correction: Record<string, unknown>) {
  const now = '2026-12-20T12:00:00.000Z';
  api.on('GET', `/essays/${ID}`, { id: ID, title: 'Redação de teste', theme: 'Tema de teste', content: 'Texto de teste.', version: 1, wordCount: 3, status: 'DRAFT', createdAt: now, updatedAt: now });
  api.on('GET', '/essays/themes', []);
  api.on('GET', '/essay-corrections/quota', { limit: 4, used: 1, remaining: 3, period: '2026-12', resetsAt: '2027-01-01T03:00:00.000Z' });
  api.on('GET', `/essays/${ID}/correction`, { essayId: ID, status: 'COMPLETED', confidence: 0.85, annulment: null, competencies, ...correction });
}

test.describe('nota da redação', () => {
  test('aparece como estimativa, com a faixa provável', async ({ page, api }) => {
    await api.signIn();
    mockEssay(api, { totalScore: 600, method: 'dois-avaliadores' });
    await page.goto(`/app/redacoes/${ID}`);
    await expect(page.getByRole('heading', { name: /Nota estimada\s*600\s*\/ 1000/ })).toBeVisible();
    await expect(page.getByText('Faixa provável: 440 a 760')).toBeVisible();
    await expect(page.getByText(/não a nota do Enem/)).toBeVisible();
    await expect(page.getByText(/Confiança:/)).toHaveCount(0);
  });

  test('nota zero por regra não mostra faixa', async ({ page, api }) => {
    await api.signIn();
    mockEssay(api, { totalScore: 0, method: 'regra', annulment: { code: 'TEXTO_INSUFICIENTE', explanation: 'Menos de 8 linhas.', citation: 'Cartilha' } });
    await page.goto(`/app/redacoes/${ID}`);
    await expect(page.getByText('Nota zero: Texto insuficiente')).toBeVisible();
    await expect(page.getByText(/Faixa provável/)).toHaveCount(0);
  });
});
