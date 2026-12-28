import { describe, expect, it, vi } from 'vitest';
import { QuestionCatalogService, summarizeIncidence } from './question-catalog.service';

const mat = { id: 'mat', name: 'Matemática' };
const topics = [
  { id: 'razao', name: 'Razão e Proporção', subject: mat },
  { id: 'log', name: 'Logaritmo', subject: mat },
  { id: 'pa', name: 'Progressões', subject: mat },
];

describe('o que mais cai', () => {
  it('soma por assunto, junta os anos e ordena do que mais cai para o que menos cai', () => {
    const result = summarizeIncidence('ENEM', [
      { topicId: 'log', year: 2024, count: 2 },
      { topicId: 'razao', year: 2023, count: 3 },
      { topicId: 'razao', year: 2025, count: 4 },
      { topicId: 'pa', year: 2025, count: 1 },
      { topicId: 'pa', year: null, count: 1 },
    ], topics);
    expect(result.questions).toBe(11);
    expect(result.years).toEqual([2025, 2024, 2023]);
    expect(result.topics.map((t) => [t.topic, t.questions, t.years])).toEqual([
      ['Razão e Proporção', 7, [2025, 2023]],
      ['Logaritmo', 2, [2024]],
      ['Progressões', 2, [2025]],
    ]);
  });

  it('linha sem assunto ou de assunto que não existe não entra na conta', () => {
    expect(summarizeIncidence('ENEM', [
      { topicId: null, year: 2025, count: 9 },
      { topicId: 'sumiu', year: 2025, count: 9 },
    ], topics)).toEqual({ exam: 'ENEM', questions: 0, years: [], topics: [] });
  });

  it('conta só questão publicada da prova pedida, sem subitem', async () => {
    const prisma: any = {
      question: { groupBy: vi.fn().mockResolvedValue([{ topicId: 'log', year: 2025, _count: { _all: 3 } }]) },
      topic: { findMany: vi.fn().mockResolvedValue([topics[1]]) },
    };
    const service = new QuestionCatalogService(prisma, {} as any, {} as any, {} as any, {} as any);
    expect((await service.topicIncidence(' enem ')).topics).toHaveLength(1);
    expect(prisma.question.groupBy.mock.calls[0][0].where).toMatchObject({
      status: 'PUBLISHED', parentId: null, exam: { equals: 'enem', mode: 'insensitive' },
    });
  });
});
