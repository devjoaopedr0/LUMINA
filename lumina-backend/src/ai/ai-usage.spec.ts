import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiService } from './ai.service';
import {
  ADMIN_AI_FEATURES,
  categoryForAccountType,
  costUsd,
  currentAiUsage,
  parseModelPrices,
  priceFor,
  readAnthropicUsage,
  readOpenAiUsage,
  withAiOperation,
  withAiUsage,
  type AiUsageCategory,
} from './ai-usage';
import {
  buildUsageHistory,
  buildUsageReport,
  resolveRowCategory,
  type HistoryCostRow,
  type HistoryCountRow,
  type UsageRow,
} from './ai-usage-report';

afterEach(() => vi.restoreAllMocks());

const ok = (content: string, prompt = 10, completion = 5) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion } }), { status: 200 });

function config(values: Record<string, string>) {
  return { get: vi.fn((key: string) => values[key]) } as never;
}

/** Espera as gravações de uso que o AiService dispara sem bloquear a resposta. */
async function flush(service: AiService) {
  await service.flushUsage();
}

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
    expect(priceFor('gemini:gemini-3.5-flash', prices)).toEqual(prices['gemini-3.5-flash']);
    expect(priceFor('nvidia/modelo:free', prices)).toEqual({ input: 0, output: 0 });
    expect(priceFor('openrouter/free', prices)).toEqual({ input: 0, output: 0 });
    expect(priceFor('desconhecido', prices)).toBeNull();
  });

  it('conhece os modelos configurados no ambiente (sem preço só os desconhecidos)', () => {
    const prices = parseModelPrices(undefined);
    for (const model of [
      'gemini-3.5-flash-lite',
      'gemini-3.5-flash',
      'gemini-3.6-flash',
      'gemini-3.7-flash',
      'gemini-3.8-flash',
      'gemini-3.1-flash-lite',
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'gpt-4o-mini',
      'claude-3-haiku-20240307',
    ]) {
      const price = priceFor(model, prices);
      expect(price, model).not.toBeNull();
      expect(price!.input, model).toBeGreaterThanOrEqual(0);
      expect(price!.output, model).toBeGreaterThan(0);
    }
  });

  it('troca o preço do Gemini 3.6 a 3.8 Flash na data anunciada, sem passar por cima de AI_MODEL_PRICES', () => {
    const before = new Date('2027-01-01T07:59:59Z');
    const after = new Date('2027-01-01T08:00:00Z');
    for (const model of ['gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-3.8-flash']) {
      expect(parseModelPrices(undefined, before)[model]).toEqual({ input: 0.75, output: 3.75, cachedInput: 0.075 });
      expect(parseModelPrices(undefined, after)[model]).toEqual({ input: 1.5, output: 7.5, cachedInput: 0.15 });
    }
    expect(parseModelPrices('gemini-3.8-flash=2/3', after)['gemini-3.8-flash']).toEqual({ input: 2, output: 3 });
    expect(parseModelPrices(undefined, after)['gemini-3.5-flash-lite'].output).toBe(2.5);
  });

  it('a entrada em cache sai pelo preço de cache', () => {
    // 1M de entrada (metade em cache) e 1M de saída no Flash-Lite.
    const price = parseModelPrices(undefined)['gemini-3.5-flash-lite'];
    expect(costUsd({ inputTokens: 1_000_000, cachedTokens: 500_000, outputTokens: 1_000_000 }, price)).toBeCloseTo(0.15 + 0.015 + 2.5, 6);
  });
});

describe('contexto e operações', () => {
  it('chega às chamadas em paralelo e o interno herda usuário, categoria e operação', async () => {
    const seen = await withAiOperation({ feature: 'ESSAY_GRADING', userId: 'aluno-1' }, () =>
      Promise.all(
        [1, 2, 3].map(async () => {
          await new Promise((r) => setTimeout(r, 1));
          return withAiUsage({ feature: 'ESSAY_OCR' }, async () => currentAiUsage());
        }),
      ),
    );
    const operationIds = new Set(seen.map((s) => s?.operationId));
    expect(operationIds.size).toBe(1);
    expect([...operationIds][0]).toMatch(/^[0-9a-f-]{36}$/);
    for (const s of seen) expect(s).toMatchObject({ feature: 'ESSAY_OCR', userId: 'aluno-1' });
    expect(currentAiUsage()).toBeUndefined();
  });

  it('withAiOperation cria uma operação nova por pedido e reaproveita a de fora', async () => {
    const outer = await withAiOperation({ feature: 'ESSAY_GRADING', userId: 'aluno-1' }, async () => {
      const inner = await withAiOperation({ feature: 'ESSAY_GRADING' }, async () => currentAiUsage());
      const explicit = await withAiOperation({ feature: 'ESSAY_OCR', operationId: 'op-explicita' }, async () => currentAiUsage());
      return { inner, explicit };
    });
    expect(outer.inner?.operationId).toBeTruthy();
    expect(outer.explicit?.operationId).toBe('op-explicita');
    const first = await withAiOperation({ feature: 'LUMINIA_CHAT', userId: 'a' }, async () => currentAiUsage());
    const second = await withAiOperation({ feature: 'LUMINIA_CHAT', userId: 'a' }, async () => currentAiUsage());
    expect(first?.operationId).not.toBe(second?.operationId);
  });

  it('o AiService grava tokens, função, aluno, operação e desfecho de cada chamada', async () => {
    const create = vi.fn().mockResolvedValue({});
    const service = new AiService(
      config({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'chave-teste', GEMINI_MODEL: 'gemini-3.5-flash-lite' }),
      undefined,
      { aiUsageEvent: { create } } as never,
    );
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: '' }, finish_reason: 'length' }], usage: { prompt_tokens: 50, completion_tokens: 800, total_tokens: 850 } }), { status: 200 }),
      )
      .mockResolvedValueOnce(ok('Oi!', 50, 10));
    // Dois modelos na cadeia: o primeiro devolve vazio, o segundo responde.
    const result = await withAiOperation({ feature: 'LUMINIA_CHAT', userId: 'aluno-1' }, () =>
      service.generateStructured({ system: 's', prompt: 'p', models: ['gemini:gemini-3.5-flash-lite', 'gemini:modelo-sem-preco'] }),
    );
    await flush(service);
    expect(result?.text).toBe('Oi!');
    expect(create).toHaveBeenCalledTimes(2);
    const first = create.mock.calls[0][0].data;
    const second = create.mock.calls[1][0].data;
    expect(first).toMatchObject({ userId: 'aluno-1', feature: 'LUMINIA_CHAT', provider: 'gemini', model: 'gemini-3.5-flash-lite', inputTokens: 50, outputTokens: 800, empty: true, status: 'EMPTY' });
    expect(second).toMatchObject({ model: 'modelo-sem-preco', outputTokens: 10, empty: false, status: 'OK' });
    expect(first.operationId).toBeTruthy();
    expect(second.operationId).toBe(first.operationId);
    // Custo gravado com o preço do momento; modelo sem preço grava vazio, sem chutar.
    expect(first.costUsd).toBeCloseTo((50 * 0.3 + 800 * 2.5) / 1_000_000, 10);
    expect(first.usdToBrl).toBe(5.5);
    expect(second.costUsd).toBeNull();
    expect(first.category).toBeNull();
  });

  it('registra cada tentativa que falha (HTTP de erro ou exceção) com o mesmo operationId e custo zero', async () => {
    const create = vi.fn().mockResolvedValue({});
    const service = new AiService(
      config({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'chave-teste' }),
      undefined,
      { aiUsageEvent: { create } } as never,
    );
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('indisponivel', { status: 500 }))
      .mockRejectedValueOnce(new Error('rede caiu'))
      .mockResolvedValueOnce(ok('resposta', 100, 20));
    const result = await withAiOperation({ feature: 'FLASHCARDS', userId: 'aluno-1' }, () =>
      service.generateStructured({ system: 's', prompt: 'p', models: ['gemini:modelo-a', 'gemini:modelo-b', 'gemini:modelo-c'] }),
    );
    await flush(service);
    expect(result?.text).toBe('resposta');
    expect(create).toHaveBeenCalledTimes(3);
    const data = create.mock.calls.map((c) => c[0].data);
    expect(data.map((d) => [d.model, d.status, d.inputTokens, d.outputTokens, d.costUsd])).toEqual([
      ['modelo-a', 'ERROR', 0, 0, 0],
      ['modelo-b', 'ERROR', 0, 0, 0],
      ['modelo-c', 'OK', 100, 20, null],
    ]);
    expect(new Set(data.map((d) => d.operationId)).size).toBe(1);
    expect(data.every((d) => d.feature === 'FLASHCARDS' && d.userId === 'aluno-1')).toBe(true);
  });

  it('resposta vazia com outro modelo na sequência encerra as tentativas sem duplicar', async () => {
    const create = vi.fn().mockResolvedValue({});
    const service = new AiService(
      config({ AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'chave-teste' }),
      undefined,
      { aiUsageEvent: { create } } as never,
    );
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: null }, finish_reason: 'length' }], usage: { prompt_tokens: 10, completion_tokens: 10 } }), { status: 200 }))
      .mockResolvedValueOnce(ok('agora sim', 10, 2));
    const result = await withAiOperation({ feature: 'TOPIC_LESSON', userId: 'aluno-1' }, () =>
      service.generateStructured({ system: 's', prompt: 'p', models: ['gemini:gemini-3.5-flash-lite', 'gemini:gemini-3.5-flash'] }),
    );
    await flush(service);
    expect(result?.text).toBe('agora sim');
    expect(create).toHaveBeenCalledTimes(2);
    const [empty, success] = create.mock.calls.map((c) => c[0].data);
    expect(empty).toMatchObject({ status: 'EMPTY', empty: true, costUsd: expect.any(Number) });
    expect(success).toMatchObject({ status: 'OK', empty: false, model: 'gemini-3.5-flash', costUsd: expect.any(Number) });
  });

  it('categoria sai do contexto, da operação administrativa ou do tipo de conta (com cache)', async () => {
    const findUnique = vi.fn().mockResolvedValue({ accountType: 'TEACHER' });
    const create = vi.fn().mockResolvedValue({});
    const service = new AiService(
      config({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-teste', AI_MODEL: 'gpt-4o-mini' }),
      undefined,
      { aiUsageEvent: { create }, user: { findUnique } } as never,
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ok('ok'));

    await withAiOperation({ feature: 'LUMINIA_CHAT', userId: 'prof-1' }, () => service.generateText({ system: 's', prompt: 'p' }));
    await withAiOperation({ feature: 'LUMINIA_CHAT', userId: 'prof-1' }, () => service.generateText({ system: 's', prompt: 'p' }));
    await flush(service);
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].data.category).toBe('INSTITUTIONAL');
    expect(create.mock.calls[1][0].data.category).toBe('INSTITUTIONAL');

    // Operação administrativa fica em ADMIN mesmo se um aluno aparecer como autor.
    await withAiOperation({ feature: ADMIN_AI_FEATURES[0], userId: 'prof-1' }, () => service.generateText({ system: 's', prompt: 'p' }));
    await flush(service);
    expect(create.mock.calls[2][0].data.category).toBe('ADMIN');
    expect(findUnique).toHaveBeenCalledTimes(1);

    // Tarefa da plataforma sem usuário também é ADMIN.
    await withAiOperation({ feature: 'TOPIC_LESSON' }, () => service.generateText({ system: 's', prompt: 'p' }));
    await flush(service);
    expect(create.mock.calls[3][0].data.category).toBe('ADMIN');
    expect(create.mock.calls[3][0].data.userId).toBeNull();

    // Categoria declarada no contexto vale para operações de produto.
    await withAiOperation({ feature: 'LUMINIA_CHAT', userId: 'prof-1', category: 'STUDENT' }, () => service.generateText({ system: 's', prompt: 'p' }));
    await flush(service);
    expect(create.mock.calls[4][0].data.category).toBe('STUDENT');
  });

  it('falha ao gravar não derruba a resposta; AI_USAGE_LOG=off desliga', async () => {
    const create = vi.fn().mockRejectedValue(new Error('banco fora'));
    const env = { AI_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-teste' };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ok('ok'));

    const service = new AiService(config(env), undefined, { aiUsageEvent: { create } } as never);
    await expect(service.generateText({ system: 's', prompt: 'p' })).resolves.toBe('ok');
    await flush(service);
    expect(create).toHaveBeenCalledOnce();

    const off = vi.fn();
    const silent = new AiService(config({ ...env, AI_USAGE_LOG: 'off' }), undefined, { aiUsageEvent: { create: off } } as never);
    await silent.generateText({ system: 's', prompt: 'p' });
    await flush(silent);
    expect(off).not.toHaveBeenCalled();
  });

  it('resolve categoria por tipo de conta', () => {
    expect(categoryForAccountType('STUDENT_INDEPENDENT')).toBe('STUDENT');
    expect(categoryForAccountType('STUDENT_INSTITUTION')).toBe('STUDENT');
    expect(categoryForAccountType('TEACHER')).toBe('INSTITUTIONAL');
    expect(categoryForAccountType('COORDINATOR')).toBe('INSTITUTIONAL');
    expect(categoryForAccountType('DIRECTOR')).toBe('INSTITUTIONAL');
    expect(categoryForAccountType('ADMIN')).toBe('ADMIN');
    expect(categoryForAccountType('OUTRO')).toBeNull();
    expect(categoryForAccountType(undefined)).toBeNull();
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
    // Linhas antigas sem categoria: professor vira ADMIN (fallback) e aluno vem de studentIds.
    const categories = Object.fromEntries(report.categories.map((c) => [c.category, c]));
    expect(categories.STUDENT.costUsd).toBeCloseTo(4, 6);
    expect(categories.ADMIN.costUsd).toBeCloseTo(0.5, 6);
    expect(categories.INSTITUTIONAL.costUsd).toBe(0);
    // Linhas antigas sem operationId: cada chamada é uma operação.
    expect(report.totals.operations).toBe(10 + 4 + 2 + 1 + 1 + 1);
  });

  it('agrupa chamadas pelo operationId, separa as categorias e calcula custo por operação e por usuário', () => {
    const report = buildUsageReport({
      rows: [
        // Operação op-1 do aluno a: uma tentativa que falhou + uma resposta, dois modelos.
        row({ userId: 'a', category: 'STUDENT', operationId: 'op-1', status: 'ERROR', calls: 1, failedCalls: 1, storedCalls: 1, storedCostUsd: 0, storedCostBrl: 0 }),
        row({ userId: 'a', category: 'STUDENT', operationId: 'op-1', status: 'OK', calls: 1, outputTokens: 1_000_000, storedCalls: 1, storedCostUsd: 2.5, storedCostBrl: 10 }),
        // Operação op-2 do aluno b.
        row({ userId: 'b', category: 'STUDENT', operationId: 'op-2', feature: 'TOPIC_LESSON', calls: 1, outputTokens: 200_000, storedCalls: 1, storedCostUsd: 0.5, storedCostBrl: 2 }),
        // Operação administrativa (sem usuário) e operação de professor (instituição).
        row({ userId: null, category: 'ADMIN', operationId: 'op-3', feature: 'EXAM_IMPORT', calls: 1, outputTokens: 200_000, storedCalls: 1, storedCostUsd: 0.5, storedCostBrl: 2 }),
        row({ userId: 'prof', category: 'INSTITUTIONAL', operationId: 'op-4', feature: 'LUMINIA_CHAT', calls: 1, outputTokens: 100_000 }),
      ],
      userCategories: new Map([
        ['a', 'STUDENT'],
        ['b', 'STUDENT'],
        ['prof', 'INSTITUTIONAL'],
      ]),
      prices: parseModelPrices(undefined),
      days: 30,
      usdToBrl: 4,
    });
    const categories = Object.fromEntries(report.categories.map((c) => [c.category, c]));
    expect(report.totals.operations).toBe(4);
    expect(report.totals.calls).toBe(5);
    expect(report.totals.failedCalls).toBe(1);
    expect(report.totals.costUsd).toBeCloseTo(2.5 + 0.5 + 0.5 + 0.25, 6);
    // R$: op-1 e op-2 e op-3 usam o câmbio gravado (4); prof (antigo) usa o de hoje (4).
    expect(report.totals.costBrl).toBeCloseTo(10 + 2 + 2 + 1, 6);
    expect(report.totals.costPerOperationUsd).toBeCloseTo(3.75 / 4, 5);

    expect(categories.STUDENT).toMatchObject({ operations: 2, calls: 3, failedCalls: 1, users: 2, costUsd: 3, costBrl: 12 });
    expect(categories.STUDENT.costPerOperationUsd).toBeCloseTo(1.5, 6);
    expect(categories.STUDENT.costPerUserUsd).toBeCloseTo(1.5, 6);
    expect(categories.ADMIN).toMatchObject({ operations: 1, calls: 1, users: 0, costUsd: 0.5 });
    expect(categories.ADMIN.costPerOperationUsd).toBeCloseTo(0.5, 6);
    expect(categories.INSTITUTIONAL).toMatchObject({ operations: 1, calls: 1, users: 1, costUsd: 0.25 });
    expect(report.otherCostUsd).toBeCloseTo(0.75, 6);

    const chat = report.byFeature.find((f) => f.feature === 'LUMINIA_CHAT')!;
    // op-1 (2 chamadas) + op-4 (1 chamada): 2 operações, 3 chamadas.
    expect(chat).toMatchObject({ operations: 2, calls: 3, failedCalls: 1, users: 2 });
    expect(chat.byCategory.map((c) => [c.category, c.operations, c.calls, c.costUsd])).toEqual([
      ['STUDENT', 1, 2, 2.5],
      ['INSTITUTIONAL', 1, 1, 0.25],
    ]);
    const lesson = report.byFeature.find((f) => f.feature === 'TOPIC_LESSON')!;
    expect(lesson).toMatchObject({ operations: 1, calls: 1, costUsd: 0.5, costBrl: 2, costPerOperationUsd: 0.5 });

    // A falha (custo zero, sem tokens) não aparece como modelo sem preço.
    expect(report.unpricedModels).toEqual([]);
    expect(report.unknownCost).toEqual({ operations: 0, calls: 0, inputTokens: 0, outputTokens: 0 });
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
    expect(report.unknownCost).toEqual({ operations: 3, calls: 3, inputTokens: 900, outputTokens: 300 });
    expect(report.unpricedModels).toEqual(['modelo-sem-preco']);
    expect(report.byModel.find((m) => m.model === 'modelo-sem-preco')?.priced).toBe(false);
  });

  it('operação sem preço não conta como custo zero e soma as operações distintas', () => {
    const report = buildUsageReport({
      rows: [
        // Operação op-x: chamada 1 em modelo sem preço + chamada 2 num modelo com preço.
        row({ userId: 'a', operationId: 'op-x', status: 'OK', calls: 1, model: 'modelo-desconhecido', inputTokens: 1000, outputTokens: 500 }),
        row({ userId: 'a', operationId: 'op-x', status: 'OK', calls: 1, model: 'gemini-3.5-flash-lite', outputTokens: 1_000_000 }),
        // Falha num modelo sem preço: sem custo e fora do alerta de "sem preço".
        row({ userId: 'a', operationId: 'op-y', status: 'ERROR', calls: 1, model: 'outro-desconhecido', failedCalls: 1, storedCalls: 1, storedCostUsd: 0, storedCostBrl: 0 }),
      ],
      userCategories: new Map([['a', 'STUDENT']]),
      prices: parseModelPrices(undefined),
      days: 30,
      usdToBrl: 5,
    });
    expect(report.totals.costUsd).toBeCloseTo(2.5, 6);
    expect(report.unpricedModels).toEqual(['modelo-desconhecido']);
    expect(report.unknownCost).toEqual({ operations: 1, calls: 1, inputTokens: 1000, outputTokens: 500 });
    expect(report.totals.operations).toBe(2);
    expect(report.totals.failedCalls).toBe(1);
  });

  it('categoria das linhas antigas: ADMIN em operação administrativa ou sem usuário; tipo de conta senão', () => {
    const users = new Map<string, AiUsageCategory | null>([
      ['a', 'STUDENT'],
      ['p', 'INSTITUTIONAL'],
    ]);
    expect(resolveRowCategory({ category: 'ADMIN', feature: 'LUMINIA_CHAT', userId: 'a' }, users)).toBe('ADMIN');
    expect(resolveRowCategory({ category: null, feature: 'EXAM_IMPORT', userId: 'a' }, users)).toBe('ADMIN');
    expect(resolveRowCategory({ category: null, feature: 'LUMINIA_CHAT', userId: null }, users)).toBe('ADMIN');
    expect(resolveRowCategory({ category: null, feature: 'LUMINIA_CHAT', userId: 'a' }, users)).toBe('STUDENT');
    expect(resolveRowCategory({ category: null, feature: 'LUMINIA_CHAT', userId: 'p' }, users)).toBe('INSTITUTIONAL');
    expect(resolveRowCategory({ category: null, feature: 'LUMINIA_CHAT', userId: 'novo' }, users)).toBe('ADMIN');
  });

  it('sem uso, tudo zero', () => {
    const report = buildUsageReport({ rows: [], studentIds: new Set(), prices: {}, days: 30, usdToBrl: 5.5 });
    expect(report.students).toEqual({ active: 0, costUsd: 0, averageUsd: 0, medianUsd: 0, p90Usd: 0, maxUsd: 0, monthlyAverageBrl: 0 });
    expect(report.totals).toMatchObject({ calls: 0, failedCalls: 0, operations: 0, costUsd: 0, costBrl: 0, costPerOperationUsd: 0 });
    expect(report.categories.map((c) => [c.category, c.operations, c.costUsd])).toEqual([
      ['STUDENT', 0, 0],
      ['ADMIN', 0, 0],
      ['INSTITUTIONAL', 0, 0],
    ]);
    expect(report.unknownCost).toEqual({ operations: 0, calls: 0, inputTokens: 0, outputTokens: 0 });
    expect(report.history).toEqual([]);
  });

  it('histórico diário: operações distintas, custo gravado + antigo, do dia mais novo ao mais antigo', () => {
    const costs: HistoryCostRow[] = [
      { date: '2026-12-27', model: 'gemini-3.5-flash-lite', storedCalls: 2, storedCostUsd: 2, storedCostBrl: 10, uncosted: { inputTokens: 0, outputTokens: 200_000, cachedTokens: 0 } },
      { date: '2026-12-27', model: 'modelo-sem-preco', storedCalls: 0, storedCostUsd: 0, storedCostBrl: 0, uncosted: { inputTokens: 500, outputTokens: 500, cachedTokens: 0 } },
      { date: '2026-12-28', model: 'gemini-3.5-flash-lite', storedCalls: 1, storedCostUsd: 0.5, storedCostBrl: 2.5, uncosted: { inputTokens: 0, outputTokens: 0, cachedTokens: 0 } },
    ];
    const counts: HistoryCountRow[] = [
      { date: '2026-12-27', calls: 4, failedCalls: 1, emptyCalls: 0, distinctOperations: 1, legacyOperations: 1, inputTokens: 500, outputTokens: 700 },
      { date: '2026-12-28', calls: 1, failedCalls: 0, emptyCalls: 0, distinctOperations: 1, legacyOperations: 0, inputTokens: 10, outputTokens: 5 },
    ];
    const history = buildUsageHistory({ costs, counts, prices: parseModelPrices(undefined), usdToBrl: 5 });
    expect(history.map((h) => h.date)).toEqual(['2026-12-28', '2026-12-27']);
    // 27/12: US$ 2 gravados (R$ 10) + 0,2M de saída antiga pela tabela de hoje (US$ 0,50 = R$ 4,5); modelo sem preço fora.
    expect(history[1]).toMatchObject({ date: '2026-12-27', operations: 2, calls: 4, failedCalls: 1 });
    expect(history[1].costUsd).toBeCloseTo(2.5, 6);
    expect(history[1].costBrl).toBeCloseTo(10 + 0.5 * 5, 6);
    expect(history[0]).toMatchObject({ date: '2026-12-28', operations: 1, calls: 1, costUsd: 0.5, costBrl: 2.5 });
  });
});
