import type { Request } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JobsController } from '../jobs/jobs.module';
import { JobsService } from '../jobs/jobs.service';
import { EmailProviderError } from '../mailer/email-provider';
import { EmailOutboxService } from '../mailer/email-outbox.service';
import { UploadBodyInterceptor } from '../uploads/upload-body.interceptor';
import { MAX_LARGE_BODY_BYTES, largeBodyLimit } from './large-bodies';
import { clientIp } from './proxy';
import { SharedLimitsService } from './shared-limits.service';
import { PART_BYTES, PART_PATH, partCount, partSize } from '../uploads/upload-rules';
import { withoutApiPrefix } from '../vercel';

const UPLOAD = '7d9f6c1e-0f7b-4a52-9f0e-0c8f3f8b7a11';
afterEach(() => vi.unstubAllEnvs());

describe('entrada da Vercel', () => {
  it.each([
    ['/api/auth/login', '/auth/login'],
    ['/api/search?q=a/api/b', '/search?q=a/api/b'],
    ['/api', '/'],
    ['/api?x=1', '/?x=1'],
    ['/apinha', '/apinha'],
    [undefined, '/'],
  ])('%s vira %s', (url, expected) => expect(withoutApiPrefix(url)).toBe(expected));

  it('na Vercel, o IP do aluno vem do Worker, e só com a chave certa', () => {
    const headers = { 'x-vercel-forwarded-for': '198.51.100.7', 'x-lumina-client-ip': '203.0.113.9', 'x-lumina-proxy-key': 'chave-do-worker-123' };
    const request = { headers, ip: '127.0.0.1', socket: {} } as unknown as Request;
    vi.stubEnv('LUMINA_SERVERLESS', '1');
    expect(clientIp(request, 'chave-do-worker-123')).toBe('203.0.113.9');
    expect(clientIp(request, 'outra-chave-qualquer')).toBe('127.0.0.1');
  });
});

describe('arquivos grandes', () => {
  it('só as rotas da lista aceitam corpo grande', () => {
    expect(largeBodyLimit('/materials')).toBe(22 * 1024 * 1024);
    expect(largeBodyLimit(`/simulations/question-scans/upload/${UPLOAD}/complete`)).toBe(5 * 1024 * 1024);
    for (const path of ['/auth/login', '/materials/ask', '/materials/x', '//materials', '/']) expect(largeBodyLimit(path)).toBeNull();
  });

  it('cada parte cabe no limite da Vercel, e a soma dá o total', () => {
    expect(PART_BYTES).toBeLessThan(4.5 * 1024 * 1024);
    const total = MAX_LARGE_BODY_BYTES;
    const sizes = Array.from({ length: partCount(total) }, (_, i) => partSize(total, i));
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(total);
    expect(Math.min(...sizes)).toBeGreaterThan(0);
    expect(PART_PATH.test(`/uploads/${UPLOAD}/parts/${sizes.length - 1}`)).toBe(true);
  });

  it('só troca o corpo com usuário autenticado e id válido', async () => {
    const uploads = { consume: vi.fn(async () => ({ title: 'ok' })) };
    const interceptor = new UploadBodyInterceptor(uploads as never);
    const run = async (request: Record<string, unknown>) => {
      await interceptor.intercept({ getType: () => 'http', switchToHttp: () => ({ getRequest: () => request }) } as never, { handle: () => null } as never);
      return request.body;
    };
    const base = { method: 'POST', path: '/materials', body: {}, headers: { 'x-upload-id': UPLOAD } };
    expect(await run({ ...base })).toEqual({});
    expect(await run({ ...base, user: { id: 'u1' }, headers: {} })).toEqual({});
    expect(uploads.consume).not.toHaveBeenCalled();
    expect(await run({ ...base, user: { id: 'u1' } })).toEqual({ title: 'ok' });
    expect(uploads.consume).toHaveBeenCalledWith('u1', UPLOAD, '/materials');
    await expect(run({ ...base, user: { id: 'u1' }, headers: { 'x-upload-id': '1' } })).rejects.toThrow('inválido');
  });
});

describe('limites compartilhados', () => {
  it('sem o banco, o limite por conta continua valendo na memória', async () => {
    const limits = new SharedLimitsService({ $queryRaw: vi.fn().mockRejectedValue(new Error('fora do ar')) } as never);
    expect(await limits.take('a', 1, 1000)).toBeNull();
    const results = [];
    for (let i = 0; i < 3; i += 1) results.push(await limits.allow('codigo', 'u1', 2, 60_000));
    expect(results).toEqual([true, true, false]);
    expect(await limits.allow('codigo', 'u2', 2, 60_000)).toBe(true);
  });

  it('limite zero nunca libera', async () => {
    const prisma = { $queryRaw: vi.fn() };
    expect(await new SharedLimitsService(prisma as never).take('a', 0, 1000)).toEqual({ allowed: false, count: 0 });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});

describe('tarefas automáticas', () => {
  const build = (take: (key: string) => unknown, broken = false) => {
    const emails = { onQueued: null as (() => void) | null };
    const run = () => ({ run: vi.fn(async () => 1) });
    const sweep = () => ({ sweep: vi.fn(async () => 1) });
    const outbox = run();
    const groups = broken ? { sweep: vi.fn().mockRejectedValue(new Error('x')) } : sweep();
    const limits = { take: vi.fn(async (key: string) => take(key)), cleanup: vi.fn() };
    const jobs = new JobsService(limits as never, emails as never, outbox as never, run() as never, run() as never, groups as never, sweep() as never, { cleanup: vi.fn() } as never, { cleanup: vi.fn() } as never, { syncDue: vi.fn() } as never);
    return { jobs, emails, outbox, limits };
  };

  it('roda só o que está na hora, e a fila de e-mails por último', async () => {
    const { jobs } = build((key) => ({ allowed: key !== 'job:uploads', count: 1 }));
    const { ran } = await jobs.runDue();
    expect(ran).not.toContain('uploads');
    expect(ran[ran.length - 1]).toBe('emails');
  });

  it('a falha de uma não impede as outras', async () => {
    const result = await build(() => ({ allowed: true, count: 1 }), true).jobs.runDue();
    expect(result.failed).toEqual(['group-rooms']);
    expect(result.ran).toHaveLength(8);
  });

  it('sem o banco, nada roda (outra instância poderia estar rodando)', async () => {
    const { jobs, outbox } = build(() => null);
    expect(await jobs.runDue()).toEqual({ ran: [], failed: [] });
    expect(outbox.run).not.toHaveBeenCalled();
  });

  it('no servidor normal não faz nada; na Vercel, consulta no máximo a cada 30 s', async () => {
    const { jobs, emails, limits } = build(() => ({ allowed: false, count: 1 }));
    jobs.onModuleInit();
    jobs.onRequest(0);
    expect(emails.onQueued).toBeNull();
    expect(limits.take).not.toHaveBeenCalled();

    vi.stubEnv('LUMINA_SERVERLESS', '1');
    jobs.onModuleInit();
    expect(emails.onQueued).toBeTypeOf('function');
    jobs.onRequest(0);
    jobs.onRequest(29_000);
    await vi.waitFor(() => expect(limits.take).toHaveBeenCalledTimes(9));
    jobs.onRequest(30_000);
    await vi.waitFor(() => expect(limits.take).toHaveBeenCalledTimes(18));
  });

  it('a rota exige o segredo e fica fechada sem ele', () => {
    const runDue = vi.fn(async () => ({ ran: [], failed: [] }));
    const controller = (secret?: string) => new JobsController({ runDue } as never, { get: () => secret } as never);
    expect(() => controller().run('Bearer undefined')).toThrow();
    expect(() => controller('').run('Bearer ')).toThrow();
    expect(() => controller('segredo-bem-grande').run()).toThrow();
    expect(() => controller('segredo-bem-grande').run('Bearer outro')).toThrow();
    expect(runDue).not.toHaveBeenCalled();
    void controller('segredo-bem-grande').run('Bearer segredo-bem-grande');
    expect(runDue).toHaveBeenCalledTimes(1);
  });
});

describe('fila com a cota esgotada', () => {
  it('espera sem gastar tentativas e não trava os outros e-mails', async () => {
    const now = new Date('2026-12-01T15:00:00Z');
    const row = (id: string) => ({ id, userId: UPLOAD, kind: 'welcome', category: 'ESSENTIAL', refs: {}, attempts: 1, firstAttemptAt: null, provider: 'brevo', createdAt: now, nextAttemptAt: now });
    const update = vi.fn(async () => ({}));
    const prisma = {
      user: { findUnique: vi.fn(async () => ({ id: UPLOAD, email: 'ana@escola.com.br', status: 'ACTIVE', deletedAt: null, profile: null })) },
      emailMessage: { updateMany: vi.fn(async () => ({ count: 1 })), findMany: vi.fn().mockResolvedValueOnce([row('m1'), row('m2')]).mockResolvedValue([]), update },
    };
    const deliver = vi.fn().mockRejectedValueOnce(new EmailProviderError('postponed', 'quota')).mockResolvedValue({ messageId: 'x' });
    const emails = { queueEnabled: true, config: { provider: 'dual', blockedDomains: [], maxRetries: 3 }, deliver };
    const outbox = new EmailOutboxService(prisma as never, emails as never, { build: async () => ({}) } as never);

    expect(await outbox.run(now)).toBe(2);
    expect(update).toHaveBeenCalledWith({
      where: { id: 'm1' },
      data: { status: 'PENDING', lockedAt: null, reason: 'postponed:quota', firstAttemptAt: null, nextAttemptAt: new Date(now.getTime() + 60 * 60_000) },
    });
    expect(deliver.mock.calls[0][0].route.provider).toBe('brevo');
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'm2' }, data: expect.objectContaining({ status: 'SENT' }) }));
  });
});
