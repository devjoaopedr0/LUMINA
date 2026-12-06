import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiService } from './ai.service';

type RateProbe = { acquireRateSlot: (p: string, m: string) => Promise<boolean> };

/** Imita o SharedLimitsService: um contador por chave, como no banco. */
function sharedCounter() {
  const counts = new Map<string, number>();
  return {
    take: vi.fn(async (key: string, max: number) => {
      const next = (counts.get(key) ?? 0) + 1;
      if (next > max) return { allowed: false, count: max };
      counts.set(key, next);
      return { allowed: true, count: next };
    }),
  };
}

function instance(env: Record<string, string>, limits?: unknown): RateProbe {
  return new AiService({ get: (k: string) => env[k] } as never, limits as never) as unknown as RateProbe;
}

describe('limite por minuto da IA entre instâncias', () => {
  afterEach(() => vi.useRealTimers());

  it('duas instâncias somam as chamadas no mesmo contador', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T12:00:10Z'));
    const env = { AI_RPM_LIMITS: 'gemini:gemini-x=2', AI_RATE_MAX_WAIT_MS: '5000' };
    const shared = sharedCounter();
    const a = instance(env, shared);
    const b = instance(env, shared);
    expect(await a.acquireRateSlot('Gemini', 'gemini-x')).toBe(true);
    expect(await b.acquireRateSlot('Gemini', 'gemini-x')).toBe(true);
    // Cada instância sozinha ainda teria vaga; juntas, o minuto acabou.
    expect(await a.acquireRateSlot('Gemini', 'gemini-x')).toBe(false);
    expect(shared.take).toHaveBeenLastCalledWith(expect.stringMatching(/^ai-rpm:Gemini:gemini-x:\d+$/), 2, 120_000);
  });

  it('sem vaga no minuto, espera o próximo minuto', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-06T12:00:50Z'));
    const env = { AI_RPM_LIMITS: 'gemini:gemini-x=1' };
    const shared = sharedCounter();
    const a = instance(env, shared);
    const b = instance(env, shared);
    expect(await a.acquireRateSlot('Gemini', 'gemini-x')).toBe(true);
    let second: boolean | null = null;
    void b.acquireRateSlot('Gemini', 'gemini-x').then((v) => (second = v));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(second).toBeNull();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(second).toBe(true);
  });

  it('se o banco não responder, vale o limite local', async () => {
    const env = { AI_RPM_LIMITS: 'gemini:gemini-x=1', AI_RATE_MAX_WAIT_MS: '1000' };
    const offline = { take: vi.fn().mockResolvedValue(null) };
    const a = instance(env, offline);
    expect(await a.acquireRateSlot('Gemini', 'gemini-x')).toBe(true);
    expect(await a.acquireRateSlot('Gemini', 'gemini-x')).toBe(false);
  });

  it('modelo sem limite configurado não consulta o banco', async () => {
    const shared = sharedCounter();
    const a = instance({}, shared);
    expect(await a.acquireRateSlot('OpenRouter', 'm')).toBe(true);
    expect(shared.take).not.toHaveBeenCalled();
  });
});
