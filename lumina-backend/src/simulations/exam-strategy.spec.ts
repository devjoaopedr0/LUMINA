import { describe, expect, it } from 'vitest';
import { examStrategy, STRATEGY_RULES, TimedItem } from './exam-strategy';

const item = (position: number, subject: string, correct: boolean, timeSeconds: number | null, extra: Partial<TimedItem> = {}): TimedItem => ({
  position, subject, area: null, correct, answered: true, timeSeconds, ...extra,
});

describe('estratégia de prova', () => {
  it('sem tempo medido em pelo menos metade das questões, não analisa', () => {
    const items = Array.from({ length: 10 }, (_, i) => item(i + 1, 'Biologia', true, i < 4 ? 120 : null));
    expect(examStrategy(items, { enem: false })).toBeNull();
    expect(examStrategy(items.slice(0, 4), { enem: false })).toBeNull();
  });

  it('ordena as matérias pelo rendimento: acertos por hora', () => {
    const items = [
      ...Array.from({ length: 5 }, (_, i) => item(i + 1, 'Matemática', i < 2, 240)),
      ...Array.from({ length: 5 }, (_, i) => item(i + 6, 'Português', i < 4, 90)),
    ];
    const s = examStrategy(items, { enem: false })!;
    expect(s.order.map((o) => o.name)).toEqual(['Português', 'Matemática']);
    expect(s.order[0]).toMatchObject({ questions: 5, correct: 4, secondsPerQuestion: 90, correctPerHour: 32 });
    expect(s.tips.some((t) => t.startsWith('Comece por Português'))).toBe(true);
  });

  it('no ENEM agrupa por área e usa 3 minutos por questão', () => {
    const items = Array.from({ length: 6 }, (_, i) => item(i + 1, 'Física', true, 150, { area: 'Ciências da Natureza' }));
    const s = examStrategy(items, { enem: true })!;
    expect(s.targetSecondsPerQuestion).toBe(STRATEGY_RULES.enemSecondsPerQuestion);
    expect(s.order.map((o) => o.name)).toEqual(['Ciências da Natureza']);
  });

  it('o ritmo de referência sai da duração do simulado', () => {
    const items = Array.from({ length: 10 }, (_, i) => item(i + 1, 'Química', true, 100));
    expect(examStrategy(items, { enem: false, durationMinutes: 20 })!.targetSecondsPerQuestion).toBe(120);
  });

  it('aponta os erros demorados, os apressados e o tempo perdido', () => {
    const items = [
      item(1, 'Física', false, 400),
      item(2, 'Física', false, 20),
      item(3, 'Física', false, 15),
      item(4, 'Física', false, 25, { answered: false }),
      item(5, 'Física', true, 120),
      item(6, 'Física', true, 600),
    ];
    const s = examStrategy(items, { enem: false })!;
    expect(s.slowMisses).toEqual({ positions: [1], seconds: 400 });
    // Em branco não é "pressa": só conta quem marcou depressa e errou.
    expect(s.rushedMisses.positions).toEqual([2, 3]);
    expect(s.tips.join(' ')).toMatch(/passou 7 minutos em uma questão que errou \(1\)/);
    expect(s.tips.join(' ')).toMatch(/2 erros vieram em menos de 30 segundos \(2, 3\)/);
  });

  it('percebe o cansaço: acerto bem menor na segunda metade', () => {
    const items = Array.from({ length: 20 }, (_, i) => item(i + 1, 'História', i < 10 ? i < 9 : i < 13, 170));
    const s = examStrategy(items, { enem: false })!;
    expect(s.halves).toEqual({ first: 90, second: 30 });
    expect(s.tips.join(' ')).toMatch(/caiu de 90% .* para 30%/);
  });

  it('ritmo lento e ritmo muito rápido geram dicas diferentes', () => {
    const slow = examStrategy(Array.from({ length: 6 }, (_, i) => item(i + 1, 'Geografia', true, 260)), { enem: false })!;
    expect(slow.tips[0]).toMatch(/acima do ideal/);
    const fast = examStrategy(Array.from({ length: 6 }, (_, i) => item(i + 1, 'Geografia', true, 60)), { enem: false })!;
    expect(fast.tips[0]).toMatch(/bem antes do tempo/);
  });
});

describe('envio e resultado com o tempo por questão', () => {
  it('guarda o tempo de cada questão e devolve a estratégia no resultado', async () => {
    const { vi } = await import('vitest');
    const { SimulationsService } = await import('./simulations.service');
    const items = Array.from({ length: 6 }, (_, i) => ({ position: i + 1, subject: 'Biologia', area: null, correctPosition: 1, alternatives: [{ position: 1 }, { position: 2 }], questionId: null }));
    const answers = items.map((it) => ({ position: it.position, selectedPosition: it.position <= 4 ? 1 : 2, timeSeconds: 120 }));
    const prisma: any = {
      simulation: { findUnique: vi.fn().mockResolvedValue({ id: 's1', createdBy: 'aluno', class: null, enemDay: null, items }) },
      simulationSubmission: {
        create: vi.fn().mockResolvedValue({}),
        findUnique: vi.fn().mockResolvedValue({ id: 'r1', correct: 4, total: 6, submittedAt: new Date(), startedAt: new Date(), answers, simulation: { items, enemDay: null, durationMinutes: null } }),
      },
      question: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn((cb: any) => cb(prisma)),
    };
    const service = new SimulationsService(prisma as never, {} as never, {} as never);
    const result = await service.submit('aluno', 's1', answers);
    expect(prisma.simulationSubmission.create.mock.calls[0][0].data.answers[0]).toEqual({ position: 1, selectedPosition: 1, timeSeconds: 120 });
    expect(result.timeSpentMinutes).toBe(12);
    expect(result.items[0].timeSeconds).toBe(120);
    expect(result.strategy).toMatchObject({ timedQuestions: 6, secondsPerQuestion: 120 });
  });

  it('envio sem tempo (versão antiga ou cartão-resposta): sem estratégia e sem tempo inventado', async () => {
    const { vi } = await import('vitest');
    const { SimulationsService } = await import('./simulations.service');
    const items = [{ position: 1, subject: 'Biologia', area: null, correctPosition: 1 }];
    const prisma: any = {
      simulationSubmission: { findUnique: vi.fn().mockResolvedValue({ id: 'r1', correct: 1, total: 1, submittedAt: new Date(), startedAt: new Date(), answers: [{ position: 1, selectedPosition: 1 }], simulation: { items, enemDay: null, durationMinutes: null } }) },
    };
    const service = new SimulationsService(prisma as never, {} as never, {} as never);
    const result = await service.submission('aluno', 's1');
    expect(result.strategy).toBeNull();
    expect(result.timeSpentMinutes).toBeNull();
    expect(result.items[0].timeSeconds).toBeNull();
  });
});
