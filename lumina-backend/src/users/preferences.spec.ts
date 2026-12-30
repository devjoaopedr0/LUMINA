import { ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { PreferencesService } from './preferences.service';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const parse = (body: unknown) => pipe.transform(body, { type: 'body', metatype: UpdatePreferencesDto });

function service(data: unknown = null) {
  const userPreference = {
    findUnique: vi.fn().mockResolvedValue(data ? { userId: 'u1', data } : null),
    upsert: vi.fn().mockResolvedValue({}),
  };
  return { userPreference, preferences: new PreferencesService({ userPreference } as never) };
}

describe('Minha LUMINA', () => {
  it('sem nada salvo, devolve vazio (o app usa os padrões)', async () => {
    expect(await service().preferences.get('u1')).toEqual({});
  });

  it('muda só o que foi enviado e mantém o resto', async () => {
    const { preferences, userPreference } = service({ theme: 'DARK', favorites: ['/app/metas'] });
    const dto = await parse({ accent: 'AZUL', companion: { kind: 'LUA', name: '  Nina ' } });
    const expected = { theme: 'DARK', favorites: ['/app/metas'], accent: 'AZUL', companion: { kind: 'LUA', name: 'Nina' } };
    expect(await preferences.update('u1', dto)).toEqual(expected);
    expect(userPreference.upsert).toHaveBeenCalledWith({ where: { userId: 'u1' }, update: { data: expected }, create: { userId: 'u1', data: expected } });
  });

  it('aceita limpar uma lista', async () => {
    const { preferences } = service({ favorites: ['/app/metas'] });
    expect(await preferences.update('u1', await parse({ favorites: [] }))).toEqual({ favorites: [] });
  });

  it.each([
    [{ theme: 'NEON' }],
    [{ favorites: ['https://exemplo.com'] }],
    [{ favorites: Array.from({ length: 9 }, (_, i) => `/app/${'abcdefghi'[i]}`) }],
    [{ blockOrder: ['OUTRO'] }],
    [{ companion: { kind: 'LUA', name: ' ' } }],
    [{ companion: { kind: 'LUA', name: 'x'.repeat(21) } }],
    [{ qualquer: 1 }],
  ])('recusa %j', async (body) => {
    await expect(parse(body)).rejects.toThrow();
  });

  it('sem a tabela (migration pendente), responde 503', async () => {
    const { preferences, userPreference } = service();
    userPreference.findUnique.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('sem tabela', { code: 'P2021', clientVersion: '7' }));
    await expect(preferences.get('u1')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
