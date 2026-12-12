import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertStorageKey, MemoryFileStore, StorageService } from './storage.service';

const service = (env: Record<string, string>) => new StorageService(new ConfigService(env));

describe('StorageService', () => {
  afterEach(() => {
    delete process.env.LUMINA_SERVERLESS;
    vi.unstubAllGlobals();
  });

  it('escolhe o Supabase quando há URL e chave; pasta local só fora de produção', () => {
    expect(service({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' }).driver()).toBe('supabase');
    expect(service({}).driver()).toBe('local');
    expect(service({ NODE_ENV: 'production' }).driver()).toBe('none');
    process.env.LUMINA_SERVERLESS = '1';
    expect(service({ STORAGE_DRIVER: 'local' }).driver()).toBe('none');
    expect(service({ STORAGE_DRIVER: 'supabase' }).driver()).toBe('none');
  });

  it('sem armazenamento configurado, responde 503 em vez de gravar no banco', async () => {
    await expect(service({ NODE_ENV: 'production' }).put('captures/u/c/i.png', Buffer.from('x'), 'image/png')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('recusa chaves com caminho relativo ou barra inicial', () => {
    expect(() => assertStorageKey('../segredo')).toThrow();
    expect(() => assertStorageKey('/captures/x.png')).toThrow();
    expect(() => assertStorageKey('captures//x.png')).toThrow();
    expect(assertStorageKey('captures/u/c/i.png')).toBe('captures/u/c/i.png');
  });

  it('no Supabase usa bucket privado e a chave só no servidor', async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    await service({ SUPABASE_URL: 'https://x.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'segredo', STORAGE_BUCKET: 'priv' }).put('captures/u/c/i.png', Buffer.from('abc'), 'image/png');
    const [bucketUrl, bucketInit] = fetch.mock.calls[0];
    expect(bucketUrl).toBe('https://x.supabase.co/storage/v1/bucket');
    expect(JSON.parse(String(bucketInit?.body))).toMatchObject({ id: 'priv', public: false });
    expect(fetch.mock.calls[1][0]).toBe('https://x.supabase.co/storage/v1/object/priv/captures/u/c/i.png');
    expect((fetch.mock.calls[1][1]?.headers as Record<string, string>).Authorization).toBe('Bearer segredo');
  });

  it('a falha do armazenamento vira mensagem simples', async () => {
    const storage = service({});
    storage.useStore({ put: vi.fn().mockRejectedValue(new Error('disco cheio')), get: vi.fn(), remove: vi.fn() });
    await expect(storage.put('captures/a.png', Buffer.from('x'), 'image/png')).rejects.toThrow(/Não foi possível acessar o arquivo/);
    const memory = new MemoryFileStore();
    storage.useStore(memory);
    await storage.put('captures/a.png', Buffer.from('ok'), 'image/png');
    expect((await storage.get('captures/a.png')).toString()).toBe('ok');
  });
});
