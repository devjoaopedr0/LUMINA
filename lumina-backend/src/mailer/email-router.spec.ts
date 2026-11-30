import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { TakeResult } from '../common/shared-limits.service';
import { readEmailConfig } from './email-config';
import { EmailProvider, EmailProviderError, EmailRoute, OutgoingEmail, ResendProvider } from './email-provider';
import { DualEmailProvider } from './email-router';

const QUOTAS = { brevoDaily: 3, resendDaily: 10, resendMonthly: 1000, resendReserve: 3 };

describe('dois serviços de e-mail', () => {
  let counts: Map<string, number>;
  let brevo: { name: string; send: Mock<EmailProvider['send']> };
  let resend: { name: string; send: Mock<EmailProvider['send']> };
  let dual: DualEmailProvider;
  let warn: Mock<(message: string) => void>;
  let dbDown: boolean;

  const take = async (key: string, max: number): Promise<TakeResult> => {
    if (dbDown) return null;
    const count = counts.get(key) ?? 0;
    if (count >= max) return { allowed: false, count };
    counts.set(key, count + 1);
    return { allowed: true, count: count + 1 };
  };
  const route = (provider: string | null = null) => {
    const r: EmailRoute & { saved: Array<string | null> } = {
      provider,
      saved: [],
      save: async (next) => { r.saved.push(next); r.provider = next; },
    };
    return r;
  };
  const email = (category: string, r?: EmailRoute) => ({ idempotencyKey: 'k', category, route: r }) as OutgoingEmail;
  const refuse = (failure: 'transient' | 'ambiguous' | 'configuration' | 'permanent' | 'postponed') => () => Promise.reject(new EmailProviderError(failure, 'x'));

  beforeEach(() => {
    counts = new Map();
    dbDown = false;
    warn = vi.fn();
    brevo = { name: 'brevo', send: vi.fn(async () => ({ messageId: 'b' })) };
    resend = { name: 'resend', send: vi.fn(async () => ({ messageId: 'r' })) };
    dual = new DualEmailProvider(brevo, resend, QUOTAS, take, warn, () => new Date('2026-12-01T12:00:00Z'));
  });

  it('essenciais vão pela Brevo; os demais, só pelo Resend', async () => {
    expect(await dual.send(email('ESSENTIAL'))).toEqual({ messageId: 'b' });
    expect(await dual.send(email('EDUCATIONAL'))).toEqual({ messageId: 'r' });
    expect([brevo.send, resend.send].map((s) => s.mock.calls.length)).toEqual([1, 1]);
  });

  it('com a cota da Brevo esgotada, os essenciais usam o Resend', async () => {
    for (let i = 0; i < 5; i += 1) await dual.send(email('ESSENTIAL'));
    expect([brevo.send, resend.send].map((s) => s.mock.calls.length)).toEqual([3, 2]);
  });

  it('os demais nunca usam a reserva dos essenciais', async () => {
    for (let i = 0; i < 7; i += 1) await dual.send(email('EDUCATIONAL'));
    await expect(dual.send(email('EDUCATIONAL'))).rejects.toMatchObject({ failure: 'postponed' });
    for (let i = 0; i < 6; i += 1) await dual.send(email('ESSENTIAL'));
    expect(resend.send).toHaveBeenCalledTimes(10);
    await expect(dual.send(email('ESSENTIAL'))).rejects.toMatchObject({ failure: 'postponed', code: 'quota' });
  });

  it.each(['transient', 'configuration', 'postponed'] as const)('recusa certa (%s) passa o essencial para a reserva', async (failure) => {
    brevo.send.mockImplementation(refuse(failure));
    const r = route();
    expect(await dual.send(email('ESSENTIAL', r))).toEqual({ messageId: 'r' });
    expect(r.saved).toEqual(['brevo', 'resend']);
  });

  it.each(['ambiguous', 'permanent'] as const)('%s não troca de serviço', async (failure) => {
    brevo.send.mockImplementation(refuse(failure));
    await expect(dual.send(email('ESSENTIAL', route()))).rejects.toMatchObject({ failure });
    expect(resend.send).not.toHaveBeenCalled();
  });

  it('depois de uma falha sem resposta, nem uma recusa certa libera a troca', async () => {
    const r = route();
    brevo.send.mockImplementationOnce(refuse('ambiguous')).mockImplementationOnce(refuse('transient'));
    await expect(dual.send(email('ESSENTIAL', r))).rejects.toMatchObject({ failure: 'ambiguous' });
    await expect(dual.send(email('ESSENTIAL', r))).rejects.toMatchObject({ failure: 'transient' });
    expect(r.provider).toBe('brevo');
    expect(await dual.send(email('ESSENTIAL', r))).toEqual({ messageId: 'b' });
    expect(resend.send).not.toHaveBeenCalled();
  });

  it('presa a um serviço sem cota, a mensagem espera em vez de trocar', async () => {
    counts.set('email:brevo:2026-12-01', 3);
    await expect(dual.send(email('ESSENTIAL', route('brevo')))).rejects.toMatchObject({ failure: 'postponed' });
    expect(resend.send).not.toHaveBeenCalled();
  });

  it('grava o serviço antes de enviar; se todos recusarem, libera a escolha', async () => {
    const r = route();
    brevo.send.mockImplementation(() => {
      expect(r.provider).toBe('brevo');
      return refuse('transient')();
    });
    resend.send.mockImplementation(refuse('transient'));
    await expect(dual.send(email('ESSENTIAL', r))).rejects.toMatchObject({ failure: 'transient' });
    expect(r.provider).toBeNull();
  });

  it('um problema no Resend não pausa a fila dos essenciais', async () => {
    resend.send.mockImplementation(refuse('configuration'));
    await expect(dual.send(email('EDUCATIONAL'))).rejects.toMatchObject({ failure: 'postponed' });
    expect(warn).toHaveBeenCalled();
  });

  it('sem o contador, só os essenciais saem', async () => {
    dbDown = true;
    await expect(dual.send(email('EDUCATIONAL'))).rejects.toMatchObject({ failure: 'postponed' });
    expect(await dual.send(email('ESSENTIAL'))).toEqual({ messageId: 'b' });
  });

  it('avisa uma vez ao passar de 80% do limite', async () => {
    for (let i = 0; i < 3; i += 1) await dual.send(email('ESSENTIAL'));
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('Resend no modo com dois serviços', () => {
  const message = { from: { name: 'LUMINA', email: 'notificacoes@luminaeduapp.com.br' }, replyTo: 'suporte@luminaeduapp.com.br', to: 'a@b.com' } as OutgoingEmail;

  it('usa o remetente e o endereço de resposta da mensagem', async () => {
    const fetchFn = vi.fn(async () => new Response('{"id":"1"}', { status: 200 }));
    await new ResendProvider('chave', null, 1000, fetchFn as never).send(message);
    const body = JSON.parse((fetchFn.mock.calls[0] as unknown as [string, { body: string }])[1].body);
    expect(body).toMatchObject({ from: 'LUMINA <notificacoes@luminaeduapp.com.br>', reply_to: 'suporte@luminaeduapp.com.br' });
  });

  it('cota esgotada espera; limite por segundo tenta de novo', async () => {
    const send = (name: string) => new ResendProvider('chave', null, 1000, (async () => new Response(JSON.stringify({ name }), { status: 429 })) as never).send(message);
    await expect(send('daily_quota_exceeded')).rejects.toMatchObject({ failure: 'postponed' });
    await expect(send('monthly_quota_exceeded')).rejects.toMatchObject({ failure: 'postponed' });
    await expect(send('rate_limit_exceeded')).rejects.toMatchObject({ failure: 'transient' });
  });
});

describe('configuração dos dois serviços', () => {
  const read = (env: Record<string, string>) => readEmailConfig((key) => env[key], 'production');
  const base = { EMAIL_ENABLED: 'true', EMAIL_PROVIDER: 'dual', BREVO_API_KEY: 'a', RESEND_API_KEY: 'b' };

  it('precisa das duas chaves', () => {
    expect(read(base).mode).toBe('full');
    expect(read({ ...base, BREVO_API_KEY: '' })).toMatchObject({ mode: 'off', problem: expect.stringContaining('dual') });
    expect(read({ ...base, RESEND_API_KEY: '' }).mode).toBe('off');
  });

  it('o uso mensal planejado cabe no plano grátis do Resend', () => {
    const { quotas } = read(base);
    expect(quotas).toEqual({ brevoDaily: 300, resendDaily: 100, resendMonthly: 3000, resendReserve: 30 });
  });
});
