import { ValidationPipe } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { InterestService, InterestSignupDto } from './interest.module';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const validate = (body: object) => pipe.transform(body, { type: 'body', metatype: InterestSignupDto }) as Promise<InterestSignupDto>;
const valid = { name: '  Marina Souza ', email: ' Marina@Demo.Lumina.dev ', role: 'STUDENT', consent: true, source: 'qrcode' };

function setup(allowed = true, accountType = 'ADMIN') {
  const upsert = vi.fn(async () => ({}));
  const rows = [{ id: 'a', data: { name: 'Marina', email: 'marina@demo.lumina.dev', role: 'STUDENT' }, createdAt: new Date(0), updatedAt: new Date(0) }];
  const prisma = {
    interestSignup: { upsert, findMany: vi.fn(async () => rows) },
    user: { findUnique: vi.fn(async () => ({ accountType })) },
  };
  const limits = { allow: vi.fn(async () => allowed) };
  return { service: new InterestService(prisma as never, limits as never), upsert, limits };
}

describe('formulário de interesse (QR code)', () => {
  it('limpa o nome e o e-mail e guarda as respostas em JSON', async () => {
    const { service, upsert, limits } = setup();
    await expect(service.register(await validate(valid), '203.0.113.9')).resolves.toEqual({ ok: true });
    expect(limits.allow).toHaveBeenCalledWith('interest', '203.0.113.9', 10, 3_600_000);
    const call = (upsert.mock.calls[0] as unknown as [{ where: object; create: { data: Record<string, unknown> } }])[0];
    expect(call.where).toEqual({ email: 'marina@demo.lumina.dev' });
    expect(call.create.data).toMatchObject({ name: 'Marina Souza', email: 'marina@demo.lumina.dev', role: 'STUDENT', source: 'qrcode' });
    expect(call.create.data.consent).toMatchObject({ text: expect.stringContaining('Lumina') });
  });

  it.each([
    [{ ...valid, role: 'ADMIN' }],
    [{ ...valid, consent: false }],
    [{ ...valid, email: 'sem-arroba' }],
    [{ ...valid, name: ' ' }],
    [{ ...valid, extra: 1 }],
    [{ ...valid, source: 'Fora do Padrão!' }],
  ])('recusa dados inválidos: %o', async (body) => {
    await expect(validate(body)).rejects.toThrow();
  });

  it('ignora robôs e respeita o limite por IP', async () => {
    const bot = setup();
    await bot.service.register(await validate({ ...valid, website: 'spam' }), 'x');
    expect(bot.upsert).not.toHaveBeenCalled();
    const busy = setup(false);
    await expect(busy.service.register(await validate(valid), 'x')).rejects.toMatchObject({ status: 429 });
    expect(busy.upsert).not.toHaveBeenCalled();
  });

  it('só a administração exporta', async () => {
    await expect(setup(true, 'ADMIN').service.export('u')).resolves.toEqual([
      expect.objectContaining({ id: 'a', name: 'Marina', role: 'STUDENT' }),
    ]);
    await expect(setup(true, 'TEACHER').service.export('u')).rejects.toMatchObject({ status: 403 });
  });
});
