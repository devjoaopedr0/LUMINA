import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { isServerless } from '../common/serverless';

/**
 * Armazenamento de arquivos (fotos das capturas, imagens de resoluções).
 * Os bytes não ficam no PostgreSQL: o banco guarda só a chave.
 *
 * - `supabase`: bucket privado do Supabase Storage. A API lê e grava com a
 *   service role key; o app nunca recebe a chave nem uma URL pública: as
 *   imagens passam pela API, que confere quem pode ver.
 * - `local`: pasta no disco, só para desenvolvimento (recusado na Vercel e
 *   em produção).
 *
 * Variáveis: STORAGE_DRIVER, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 * STORAGE_BUCKET e STORAGE_LOCAL_DIR (ver .env.example).
 */
export interface FileStore {
  put(key: string, bytes: Buffer, mimeType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(keys: string[]): Promise<void>;
}

export class StorageNotConfiguredError extends Error {}

const KEY = /^[a-z0-9][a-z0-9/_.-]{2,299}$/;

/** Recusa chave fora do padrão (sem `..`, sem barra inicial). */
export function assertStorageKey(key: string): string {
  if (!KEY.test(key) || key.includes('..') || key.includes('//')) throw new Error(`Chave de arquivo inválida: ${key}`);
  return key;
}

/** Guarda em memória: usado nos testes. */
export class MemoryFileStore implements FileStore {
  readonly files = new Map<string, { bytes: Buffer; mimeType: string }>();
  async put(key: string, bytes: Buffer, mimeType: string) {
    this.files.set(assertStorageKey(key), { bytes: Buffer.from(bytes), mimeType });
  }
  async get(key: string) {
    const file = this.files.get(assertStorageKey(key));
    if (!file) throw new Error('Arquivo não encontrado.');
    return file.bytes;
  }
  async remove(keys: string[]) {
    for (const key of keys) this.files.delete(key);
  }
}

class LocalFileStore implements FileStore {
  constructor(private readonly root: string) {}
  private path(key: string) {
    return join(this.root, ...assertStorageKey(key).split('/'));
  }
  async put(key: string, bytes: Buffer) {
    const path = this.path(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  async get(key: string) {
    return readFile(this.path(key));
  }
  async remove(keys: string[]) {
    await Promise.all(keys.map((key) => rm(this.path(key), { force: true })));
  }
}

class SupabaseFileStore implements FileStore {
  private bucketReady: Promise<void> | null = null;
  constructor(
    private readonly url: string,
    private readonly key: string,
    private readonly bucket: string,
  ) {}

  private headers(extra: Record<string, string> = {}) {
    // Chave nova (sb_secret_…) não é JWT: vai só em apikey. A antiga (service_role, JWT) vai nos dois.
    if (this.key.startsWith('sb_')) return { apikey: this.key, ...extra };
    return { Authorization: `Bearer ${this.key}`, apikey: this.key, ...extra };
  }

  /** Cria o bucket privado na primeira gravação (se já existe, segue). */
  private ensureBucket(): Promise<void> {
    this.bucketReady ??= (async () => {
      const response = await fetch(`${this.url}/storage/v1/bucket`, {
        method: 'POST',
        headers: this.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id: this.bucket, name: this.bucket, public: false, file_size_limit: 10 * 1024 * 1024 }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok && response.status !== 409 && response.status !== 400) {
        this.bucketReady = null;
        throw new Error(`Supabase Storage recusou criar o bucket (${response.status}).`);
      }
    })();
    return this.bucketReady;
  }

  private objectUrl(key: string) {
    return `${this.url}/storage/v1/object/${this.bucket}/${assertStorageKey(key)}`;
  }

  async put(key: string, bytes: Buffer, mimeType: string) {
    await this.ensureBucket();
    const response = await fetch(this.objectUrl(key), {
      method: 'POST',
      headers: this.headers({ 'Content-Type': mimeType, 'x-upsert': 'true', 'Cache-Control': 'private, max-age=0' }),
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Supabase Storage recusou o arquivo (${response.status}).`);
  }

  async get(key: string) {
    const response = await fetch(this.objectUrl(key), { headers: this.headers(), signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Supabase Storage não devolveu o arquivo (${response.status}).`);
    return Buffer.from(await response.arrayBuffer());
  }

  async remove(keys: string[]) {
    if (!keys.length) return;
    const response = await fetch(`${this.url}/storage/v1/object/${this.bucket}`, {
      method: 'DELETE',
      headers: this.headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ prefixes: keys.map(assertStorageKey) }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Supabase Storage não apagou os arquivos (${response.status}).`);
  }
}

@Injectable()
export class StorageService implements FileStore {
  private readonly logger = new Logger(StorageService.name);
  private store: FileStore | null = null;

  constructor(private readonly config: ConfigService) {}

  /** Troca o armazenamento (testes). */
  useStore(store: FileStore) {
    this.store = store;
  }

  /** Qual armazenamento está em uso, para a tela de saúde e os logs. */
  driver(): 'supabase' | 'local' | 'none' {
    const chosen = this.config.get<string>('STORAGE_DRIVER')?.toLowerCase();
    const hasSupabase = Boolean(this.config.get<string>('SUPABASE_URL') && this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY'));
    if (chosen === 'supabase' || (!chosen && hasSupabase)) return hasSupabase ? 'supabase' : 'none';
    const production = isServerless() || this.config.get<string>('NODE_ENV') === 'production';
    if (chosen === 'local' || !chosen) return production ? 'none' : 'local';
    return 'none';
  }

  private resolveStore(): FileStore {
    if (this.store) return this.store;
    switch (this.driver()) {
      case 'supabase':
        this.store = new SupabaseFileStore(
          this.config.get<string>('SUPABASE_URL')!.replace(/\/+$/, ''),
          this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY')!,
          this.config.get<string>('STORAGE_BUCKET') || 'lumina-privado',
        );
        break;
      case 'local':
        this.store = new LocalFileStore(resolve(this.config.get<string>('STORAGE_LOCAL_DIR') || '.storage'));
        this.logger.warn('Arquivos gravados em pasta local (só desenvolvimento).');
        break;
      default:
        throw new StorageNotConfiguredError('O armazenamento de arquivos não está configurado neste ambiente.');
    }
    return this.store;
  }

  private async run<T>(action: (store: FileStore) => Promise<T>): Promise<T> {
    try {
      return await action(this.resolveStore());
    } catch (error) {
      if (error instanceof StorageNotConfiguredError) throw new ServiceUnavailableException(error.message);
      this.logger.warn(`Armazenamento falhou: ${(error as Error).message}`);
      throw new ServiceUnavailableException('Não foi possível acessar o arquivo agora. Tente de novo em instantes.');
    }
  }

  put(key: string, bytes: Buffer, mimeType: string) {
    return this.run((store) => store.put(key, bytes, mimeType));
  }

  get(key: string) {
    return this.run((store) => store.get(key));
  }

  /** Apagar é melhor esforço: arquivo que sobrar é limpo depois. */
  async remove(keys: string[]) {
    if (!keys.length) return;
    try {
      await this.resolveStore().remove(keys);
    } catch (error) {
      this.logger.warn(`Não apagou ${keys.length} arquivo(s): ${(error as Error).message}`);
    }
  }
}
