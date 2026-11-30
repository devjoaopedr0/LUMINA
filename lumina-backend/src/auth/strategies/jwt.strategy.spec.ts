import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../auth.service';
import { JwtStrategy } from './jwt.strategy';

const config = { get: () => 'segredo-de-teste' } as unknown as ConfigService;
const payload = (sub: string, sessionId = 's1') => ({ sub, sessionVersion: 0, sessionId }) as never;
const build = (validateUserById: unknown) => new JwtStrategy(config, { validateUserById } as AuthService);

describe('JwtStrategy', () => {
  it('chamadas simultâneas da mesma sessão dividem a consulta, com cópias separadas', async () => {
    const validateUserById = vi.fn(async (id: string) => ({ id }));
    const strategy = build(validateUserById);
    const [a, b] = await Promise.all([strategy.validate(payload('ana')), strategy.validate(payload('ana'))]);
    expect(validateUserById).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });

  it('usuários e sessões diferentes nunca dividem a consulta', async () => {
    const validateUserById = vi.fn(async (id: string) => ({ id }));
    const strategy = build(validateUserById);
    const users = await Promise.all([strategy.validate(payload('ana')), strategy.validate(payload('beto')), strategy.validate(payload('ana', 's2'))]);
    expect(validateUserById).toHaveBeenCalledTimes(3);
    expect(users.map((u) => u.id)).toEqual(['ana', 'beto', 'ana']);
  });

  it('não guarda o resultado: a sessão revogada é recusada na requisição seguinte', async () => {
    const validateUserById = vi.fn()
      .mockResolvedValueOnce({ id: 'ana' })
      .mockRejectedValueOnce(new UnauthorizedException())
      .mockResolvedValueOnce({ id: 'ana' });
    const strategy = build(validateUserById);
    await strategy.validate(payload('ana'));
    await expect(strategy.validate(payload('ana'))).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(strategy.validate(payload('ana'))).resolves.toMatchObject({ id: 'ana' });
  });
});
