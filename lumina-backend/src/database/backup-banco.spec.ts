import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

/** Só bancos temporários em memória: este teste nunca lê o DATABASE_URL. */
const PASSWORD = 'senha-de-teste-123';
const TRICKY = 'ação "aspas" \\ barra\ttab\nlinha\r\n\\. \\N 数 fim';
const quiet = () => undefined;

/**
 * O servidor do PGlite executa cada mensagem sozinha, e o COPY de entrada chega
 * em várias (pedido, dados, fim). Aqui elas são juntadas antes de executar, como
 * o Postgres de verdade faz.
 */
function joinCopyMessages(db: PGlite) {
  const run = db.execProtocolRawStream.bind(db);
  let pending: Buffer[] | null = null;
  db.execProtocolRawStream = async (message, options) => {
    const type = String.fromCharCode(message[0]);
    if (type === 'Q' && Buffer.from(message).includes('FROM STDIN')) {
      pending = [Buffer.from(message)];
      options?.onRawData(new Uint8Array([71, 0, 0, 0, 7, 0, 0, 0])); // CopyInResponse
      return;
    }
    if (!pending) return run(message, options);
    pending.push(Buffer.from(message));
    if (type !== 'c') return;
    const whole = Buffer.concat(pending);
    pending = null;
    const out: Uint8Array[] = [];
    await run(new Uint8Array(whole), { ...options, onRawData: (data) => void out.push(data.slice()) });
    const answer = Buffer.concat(out);
    // O CopyInResponse já foi enviado.
    options?.onRawData(new Uint8Array(answer[0] === 71 ? answer.subarray(1 + answer.readInt32BE(1)) : answer));
  };
}

async function serve(port: number) {
  const db = await PGlite.create({ extensions: { unaccent } });
  joinCopyMessages(db);
  const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1' });
  await server.start();
  return {
    db,
    url: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`,
    stop: async () => {
      await server.stop();
      await db.close();
    },
  };
}

describe('backup do banco', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lumina-backup-'));
  const file = join(dir, 'exemplo.luminabk');
  const port = 20000 + Math.floor(Math.random() * 20000);
  let script: any;
  let source: Awaited<ReturnType<typeof serve>>;
  let made: { tables: number; rows: number; bytes: number };

  beforeAll(async () => {
    script = await import(/* @vite-ignore */ pathToFileURL(resolve('scripts/backup-banco.mjs')).href);
    source = await serve(port);
    const { db } = source;
    await db.exec(`CREATE TABLE "_prisma_migrations" ("id" VARCHAR(36) PRIMARY KEY NOT NULL, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ, "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ, "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`);
    for (const name of readdirSync('prisma/migrations').filter((n) => /^\d/.test(n)).sort()) {
      await db.exec(readFileSync(join('prisma/migrations', name, 'migration.sql'), 'utf8'));
      await db.query(`INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name) VALUES (gen_random_uuid()::text, 'x', now(), $1)`, [name]);
    }
    // Uma linha com texto difícil em cada tabela que aceitar.
    await db.exec('SET session_replication_role = replica');
    const { rows } = await db.query<{ t: string; c: string; ty: string; k: string; e: string | null }>(`
      SELECT c.relname t, a.attname c, format_type(a.atttypid, a.atttypmod) ty, ty.typtype::text k,
        (SELECT enumlabel FROM pg_enum WHERE enumtypid = a.atttypid ORDER BY enumsortorder LIMIT 1) e
      FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_type ty ON ty.oid = a.atttypid
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped
        AND a.attgenerated = '' AND c.relname <> '_prisma_migrations'`);
    const literal = (r: (typeof rows)[number]) => {
      if (r.e) return `'${r.e}'`;
      if (r.ty.endsWith('[]')) return `'{}'`;
      if (r.ty === 'uuid') return 'gen_random_uuid()';
      if (r.ty === 'text') return `'${TRICKY.replaceAll("'", "''")}'`;
      if (r.ty.startsWith('character')) return `'ab'`;
      if (r.ty.startsWith('json')) return `'{"a": "x\\ny", "n": 0.10}'`;
      if (r.ty.startsWith('timestamp') || r.ty === 'date') return `'2026-12-27 10:11:12.345'`;
      if (r.ty === 'boolean') return 'true';
      if (r.ty === 'bytea') return `'\\x00ff'`;
      return '1';
    };
    for (const table of new Set(rows.map((r) => r.t))) {
      const cols = rows.filter((r) => r.t === table);
      await db.exec(`INSERT INTO "${table}" (${cols.map((c) => `"${c.c}"`).join(', ')}) VALUES (${cols.map(literal).join(', ')})`).catch(quiet);
    }
    await db.exec('SET session_replication_role = origin');
    // Como em produção: proteção por linha ligada em tudo, mesmo onde a migration não liga.
    for (const table of new Set(rows.map((r) => r.t))) await db.exec(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
    made = await script.makeBackup({ url: source.url, file, password: PASSWORD, log: quiet });
  }, 120_000);

  afterAll(async () => {
    await source?.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('copia todas as tabelas e restaura tudo igual num banco temporário', async () => {
    expect(made.tables).toBeGreaterThan(100);
    expect(made.rows).toBeGreaterThan(150);
    const result = await script.testRestore({ file, password: PASSWORD, log: quiet });
    expect(result.problems).toEqual([]);
    expect(result.rows).toBe(made.rows);
    expect(readdirSync(dir)).toEqual(['exemplo.luminabk']);
  }, 120_000);

  it('restaura num banco vazio e recusa um que já tem tabelas', async () => {
    const target = await serve(port + 1);
    try {
      const result = await script.restoreBackup({ file, password: PASSWORD, url: target.url, log: quiet });
      expect(result.problems).toEqual([]);
      await expect(script.restoreBackup({ file, password: PASSWORD, url: target.url, log: quiet })).rejects.toThrow('já tem');
    } finally {
      await target.stop();
    }
  }, 120_000);

  it('não abre com senha errada, arquivo alterado ou cortado, nem deixa texto legível', async () => {
    const bytes = readFileSync(file);
    expect(bytes.includes('CREATE TABLE')).toBe(false);
    await expect(script.testRestore({ file, password: 'outra-senha-1234', log: quiet })).rejects.toThrow('Senha errada');
    const changed = join(dir, 'alterado');
    const flipped = Buffer.from(bytes);
    flipped[Math.floor(bytes.length / 2)] ^= 1;
    writeFileSync(changed, flipped);
    await expect(script.testRestore({ file: changed, password: PASSWORD, log: quiet })).rejects.toThrow('Senha errada');
    const cut = join(dir, 'cortado');
    writeFileSync(cut, bytes.subarray(0, -1000));
    await expect(script.testRestore({ file: cut, password: PASSWORD, log: quiet })).rejects.toThrow('Senha errada');
    const extra = join(dir, 'sobra');
    copyFileSync(file, extra);
    appendFileSync(extra, 'x');
    await expect(script.testRestore({ file: extra, password: PASSWORD, log: quiet })).rejects.toThrow('Senha errada');
  }, 60_000);
});
