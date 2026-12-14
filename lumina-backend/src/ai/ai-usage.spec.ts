import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiService } from './ai.service';
import { costUsd, currentAiUsage, parseModelPrices, priceFor, readAnthropicUsage, readOpenAiUsage, withAiUsage } from './ai-usage';
import { buildUsageReport, type UsageRow } from './ai-usage-report';

afterEach(() => vi.restoreAllMocks());

describe('leitura de tokens', () => {
  it('soma o raciocínio que o provedor conta só no total', () => {
    expect(readOpenAiUsage({ usage: { prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1500 } })).toEqual({
      inputTokens: 1000,
      outputTokens: 500,
      reasoningTokens: 300,
      cachedTokens: 0,
    });
  });

  it('usa o detalhamento quando o raciocínio já está na saída', () => {
    expect(
      readOpenAiUsage({
        usage: { prompt_tokens: 800, completion_tokens: 400, total_tokens: 1200, completion_tokens_details: { reasoning_tokens: 150 }, prompt_tokens_details: { cached_tokens: 300 } },
      }),
    ).toEqual({ inputTokens: 800, outputTokens: 400, reasoningTokens: 150, cachedTokens: 300 });
  });

  it('sem usage, nada é registrado', () => {
    expect(readOpenAiUsage({ choices: [] })).toBeNull();
    expect(readOpenAiUsage({ usage: { prompt_tokens: 0, completion_tokens: 0 } })).toBeNull();
    expect(readAnthropicUsage({ usage: { input_tokens: 120, output_tokens: 40, cache_read_input_tokens: 30 } })).toEqual({
      inputTokens: 150,
      outputTokens: 40,
      reasoningTokens: 0,
      cachedTokens: 30,
    });
  });
});

describe('preços', () => {
  it('lê AI_MODEL_PRICES e mantém o padrão do Gemini', () => {
    const prices = parseModelPrices('gpt-4o-mini=0.15/0.60; quebrado=abc; outro=1/2/0.5');
    expect(prices['gpt-4o-mini']).toEqual({ input: 0.15, output: 0.6 });
    expect(prices.outro).toEqual({ input: 1, output: 2, cachedInput: 0.5 });
    expect(prices.quebrado).toBeUndefined();
    expect(prices['gemini-3.5-flash-lite'].output).toBe(2.5);
  });

  it('acha o preço com ou sem prefixo do provedor; modelo :free custa zero', () => {
    const prices = parseModelPrices(undefined);
    expect(priceFor('gemini:gemini-3.5-flash-lite', prices)).toEqual(prices['gemini-3.5-flash-lite']);
    expect(priceFor('google/gemini-3.5-flash-lite', prices)).toEqual(prices['gemini-3.5-flash-lite']);
    expect(priceFor('nvidia/modelo:free', prices)).toEqual({ input: 0, output: 0 });
    expect(priceFor('desconhecido', prices)).toBeNull();
  });

  it('a entrada em cache sai pelo preço de cache', () => {
    // 1M de entrada (metade em cache) e 1M de saída no Flash-Lite.
    const price = parseModelPrices(undefined)['gemini-3.5-flash-lite'];
    expect(costUsd({ inputTokens: 1_000_000, cachedTokens: 500_000, outputTokens: 1_000_000 }, price)).toBeCloseTo(0.15 + 0.015 + 2.5, 6);
  });
});

describe('contexto da chamada', () => {
  it('chega às chamadas em paralelo e o interno herda o usuário', async () => {
    const seen = await withAiUsage({ feature: 'ESSAY_GRADING', userId: 'aluno-1' }, () =>
      Promise.all([1, 2, 3].map(async () => {
        await new Promise((r) => setTimeout(r, 1));
        return withAiUsage({ feature: 'ESSAY_OCR' }, async () => currentAiUsage());
      })),
    );
    expect(seen).toEqual([1, 2, 3].map(() => ({ feature: 'ESSAY_OCR', userId: 'aluno-1' })));
    expect(currentAiUsage()).toBeUndefined();
  });

  it('o AiService grava os tokens com a função e o aluno, inclusive resposta vazia', async () => {
    const create = vi.fn().mockResolvedValue({});
    const service = new AiService(
      { get: vi.fn((key: string) => ({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'chave-teste', GEMINI_MODEL: 'gemini-3.5-flash-lite' } as Record<string, string>)[key]) } as never,
      undefined,
      { aiUsageEvent: { create } } as never,
    );
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: '' }, finish_reason: 'length' }], usage: { prompt_tokens: 50, completion_tokens: 800, total_tokens: 850 } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: 'Oi!' } }], usage: { prompt_tokens: 50, completion_tokens: 10, total_tokens: 60 } }), { status: 200 }));
    // Dois modelos na cadeia: o primeiro devolve vazio, o segundo responde.
    const result = await withAiUsage({ feature: 'LUMINIA_CHAT', userId: 'aluno-1' }, () =>
      service.generateStructured({ system: 's', prompt: 'p', models: ['gemini:gemini-3.5-flash-lite', 'gemini:gemini-3.5-flash'] }),
    );
    expect(result?.text).toBe('Oi!');
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][0].data).toMatchObject({ userId: 'aluno-1', feature: 'LUMINIA_CHAT', provider: 'gemini', model: 'gemini-3.5-flash-lite', inputTokens: 50, outputTokens: 800, empty: true });
    expect(create.mock.calls[1][0].data).toMatchObject({ model: 'gemini-3.5-flash', outputTokens: 10, empty: false });
    // Custo gravado com o preço do momento; modelo sem preço grava vazio, sem chutar.
    expect(create.mock.calls[0][0].data.costUsd).toBeCloseTo((50 * 0.3 + 800 * 2.5) / 1_000_000, 10);
    expect(create.mock.calls[0][0].data.usdToBrl).toBe(5.5);
    expect(create.mock.calls[1][0].data.costUsd).toBeNull();
  });

  it('falha ao gravar não derruba a resposta; AI_USAGE_LOG=off desliga', async () => {
    const create = vi.fn().mockRejectedValue(new Error('banco fora'));
    const config = (extra: Record<string, string>) => ({ get: vi.fn((key: string) => ({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-teste', ...extra } as Record<string, string>)[key]) }) as never;
    const response = () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 5, completion_tokens: 5 } }), { status: 200 });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => response());

    await expect(new AiService(config({}), undefined, { aiUsageEvent: { create } } as never).generateText({ system: 's', prompt: 'p' })).resolves.toBe('ok');
    expect(create).toHaveBeenCalledOnce();

    const off = vi.fn();
    await new AiService(config({ AI_USAGE_LOG: 'off' }), undefined, { aiUsageEvent: { create: off } } as never).generateText({ system: 's', prompt: 'p' });
    expect(off).not.toHaveBeenCalled();
  });
});

describe('relatório de custo', () => {
  const row = (over: Partial<UsageRow>): UsageRow => ({
    userId: null,
    feature: 'LUMINIA_CHAT',
    provider: 'gemini',
    model: 'gemini-3.5-flash-lite',
    calls: 1,
    emptyCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    ...over,
  });

  it('separa alunos de equipe e plataforma, com média, mediana e p90', () => {
    const report = buildUsageReport({
      rows: [
        // Aluno A: 1M de saída = US$ 2,50. Aluno B: 0,4M = US$ 1,00. Aluno C: 0,2M = US$ 0,50.
        row({ userId: 'a', calls: 10, outputTokens: 1_000_000 }),
        row({ userId: 'b', calls: 4, outputTokens: 400_000, feature: 'ESSAY_GRADING' }),
        row({ userId: 'c', calls: 2, outputTokens: 200_000 }),
        // Professor e resumo de teoria (sem usuário) não entram na média do aluno.
        row({ userId: 'prof', outputTokens: 100_000 }),
        row({ feature: 'TOPIC_LESSON', outputTokens: 100_000 }),
        row({ userId: 'a', model: 'modelo-sem-preco', outputTokens: 999 }),
      ],
      studentIds: new Set(['a', 'b', 'c']),
      prices: parseModelPrices(undefined),
      days: 15,
      usdToBrl: 5,
    });
    expect(report.students).toMatchObject({ active: 3, costUsd: 4, medianUsd: 1, p90Usd: 2.5, maxUsd: 2.5 });
    expect(report.students.averageUsd).toBeCloseTo(4 / 3, 6);
    // 15 dias projetados para 30: o dobro, em reais.
    expect(report.students.monthlyAverageBrl).toBeCloseTo((4 / 3) * 5 * 2, 3);
    expect(report.otherCostUsd).toBeCloseTo(0.5, 6);
    expect(report.totals.costUsd).toBeCloseTo(4.5, 6);
    expect(report.unpricedModels).toEqual(['modelo-sem-preco']);
    expect(report.byFeature[0]).toMatchObject({ feature: 'LUMINIA_CHAT', label: 'LuminIA (chat)', users: 3 });
    expect(report.byFeature.find((f) => f.feature === 'ESSAY_GRADING')?.costPerCallUsd).toBeCloseTo(0.25, 6);
  });

  it('o custo gravado vale; o que não tem preço fica à parte, fora dos totais', () => {
    const report = buildUsageReport({
      rows: [
        // 10 chamadas: 6 gravaram US$ 3,00 (cotação 5 → R$ 15); as 4 antigas saem pela tabela de hoje.
        row({ userId: 'a', calls: 10, outputTokens: 2_000_000, storedCalls: 6, storedCostUsd: 3, storedCostBrl: 15, uncosted: { inputTokens: 0, outputTokens: 400_000, cachedTokens: 0 } }),
        row({ userId: 'a', model: 'modelo-sem-preco', calls: 3, inputTokens: 900, outputTokens: 300 }),
      ],
      studentIds: new Set(['a']),
      prices: parseModelPrices(undefined),
      days: 30,
      usdToBrl: 6,
    });
    expect(report.totals.costUsd).toBeCloseTo(3 + 1, 6);
    // R$ 15 da cotação gravada + US$ 1 pela cotação de hoje.
    expect(report.totals.costBrl).toBeCloseTo(15 + 6, 6);
    expect(report.unknownCost).toEqual({ calls: 3, inputTokens: 900, outputTokens: 300 });
    expect(report.unpricedModels).toEqual(['modelo-sem-preco']);
  });

  it('sem uso, tudo zero', () => {
    const report = buildUsageReport({ rows: [], studentIds: new Set(), prices: {}, days: 30, usdToBrl: 5.5 });
    expect(report.students).toEqual({ active: 0, costUsd: 0, averageUsd: 0, medianUsd: 0, p90Usd: 0, maxUsd: 0, monthlyAverageBrl: 0 });
    expect(report.totals.calls).toBe(0);
  });
});
