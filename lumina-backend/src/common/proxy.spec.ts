import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { SharedLimitsService } from './shared-limits.service';
import { clientIp, isFromProxy, proxyGuard } from './proxy';

const SECRET = 'chave-de-teste-com-mais-de-32-caracteres';
const request = (headers: Record<string, string>) => ({ headers, ip: '172.18.0.3', socket: {} }) as unknown as Request;

describe('entrada pela Cloudflare', () => {
  const run = (secret: string | undefined, headers: Record<string, string>) => {
    const next = vi.fn();
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    proxyGuard(secret)(request(headers), { status } as unknown as Response, next);
    return { passed: next.mock.calls.length === 1, status: (status.mock.calls as unknown[][])[0]?.[0] };
  };

  it('com a chave configurada, só passa quem a envia', () => {
    expect(run(SECRET, { 'x-lumina-proxy-key': SECRET })).toEqual({ passed: true, status: undefined });
    for (const headers of [{}, { 'x-lumina-proxy-key': '' }, { 'x-lumina-proxy-key': `${SECRET}x` }] as Array<Record<string, string>>) {
      expect(run(SECRET, headers)).toEqual({ passed: false, status: 403 });
    }
  });

  it('em desenvolvimento, nada é exigido', () => {
    expect(run(undefined, {}).passed).toBe(true);
  });

  it('sem segredo configurado, ninguém é considerado o Worker', () => {
    expect(isFromProxy({ 'x-lumina-proxy-key': '' }, '')).toBe(false);
    expect(isFromProxy({ 'x-lumina-proxy-key': 'undefined' }, undefined)).toBe(false);
  });

  it('o IP enviado só vale quando vem do Worker', () => {
    const forged = { 'x-lumina-client-ip': '203.0.113.9' };
    expect(clientIp(request(forged), undefined)).toBe('172.18.0.3');
    expect(clientIp(request(forged), SECRET)).toBe('172.18.0.3');
    expect(clientIp(request({ ...forged, 'x-lumina-proxy-key': SECRET }), SECRET)).toBe('203.0.113.9');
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
