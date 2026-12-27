/**
 * Backup criptografado do banco, com teste de restauração. Guia: docs/BACKUP_BANCO.md
 *
 *   node scripts/backup-banco.mjs fazer                      copia, criptografa e testa
 *   node scripts/backup-banco.mjs testar <arquivo>           restaura num banco temporário e confere
 *   node scripts/backup-banco.mjs restaurar <arquivo>        grava no banco vazio de RESTAURAR_EM_URL
 *
 * A produção é só lida: a cópia roda numa transação READ ONLY, com uma foto única
 * do banco. A senha é digitada na hora e não fica em arquivo nem no histórico.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync, closeSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGunzip, createGzip } from 'node:zlib';

const { Client } = createRequire(import.meta.url)('pg');
const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const MIGRATIONS = join(ROOT, 'prisma', 'migrations');

// Arquivo: MAGIC + sal (16) + iv (12) + gzip criptografado (AES-256-GCM) + selo (16).
const MAGIC = Buffer.from('LUMINABK1');
const HEADER = MAGIC.length + 28;
const TAG = 16;
const MIN_PASSWORD = 12;
const FRAME = 1 << 20;
const PAGES = 500;

const q = (name) => `"${name.replaceAll('"', '""')}"`;
const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
const keyOf = (password, salt) => scryptSync(password, salt, 32, { N: 1 << 16, r: 8, p: 1, maxmem: 256 << 20 });

/** Mesmo formato de texto nos dois bancos, para as impressões digitais baterem. */
const SESSION = `SET search_path = public, extensions; SET TimeZone = 'UTC'; SET DateStyle = 'ISO, MDY'; SET IntervalStyle = 'postgres'; SET extra_float_digits = 1; SET bytea_output = 'hex'; SET statement_timeout = 0;`;

// ------------------------------------------------------------ estrutura

const USER_TABLES = `c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'`;
const STRUCTURE = {
  colunas: `SELECT concat_ws(' ', c.relname, a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, pg_get_expr(d.adbin, d.adrelid), a.attgenerated::text, a.attidentity::text) x
    FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum WHERE ${USER_TABLES} AND a.attnum > 0 AND NOT a.attisdropped`,
  restrições: `SELECT concat_ws(' ', conrelid::regclass, conname, pg_get_constraintdef(oid)) x FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype <> 'n'`,
  índices: `SELECT indexdef x FROM pg_indexes WHERE schemaname = 'public'`,
  enums: `SELECT t.typname || ': ' || string_agg(e.enumlabel, ', ' ORDER BY e.enumsortorder) x FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid WHERE t.typnamespace = 'public'::regnamespace GROUP BY t.typname`,
  // As de gatilho de evento (rls_auto_enable) não vêm das migrations: docs/BACKUP_BANCO.md.
  funções: `SELECT pg_get_functiondef(p.oid) x FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND p.prorettype <> 'event_trigger'::regtype AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')`,
  gatilhos: `SELECT pg_get_triggerdef(t.oid) x FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE NOT t.tgisinternal AND c.relnamespace = 'public'::regnamespace`,
  visões: `SELECT c.relname || ' ' || pg_get_viewdef(c.oid) x FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm') AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e')`,
  'acesso por linha': `SELECT concat_ws(' ', c.relname, c.relrowsecurity, c.relforcerowsecurity) x FROM pg_class c WHERE ${USER_TABLES}`,
  políticas: `SELECT concat_ws(' ', tablename, policyname, cmd, roles::text, qual, with_check) x FROM pg_policies WHERE schemaname = 'public'`,
};

async function structureOf(rows) {
  const out = {};
  for (const [name, sql] of Object.entries(STRUCTURE)) out[name] = (await rows(sql)).map((r) => r.x).sort();
  return out;
}

const tablesOf = async (rows) =>
  (await rows(`SELECT c.relname AS name, (SELECT array_to_json(array_agg(a.attname ORDER BY a.attnum))::text FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = '') AS columns
    FROM pg_class c WHERE ${USER_TABLES} ORDER BY 1`)).map((t) => ({ name: t.name, columns: JSON.parse(t.columns) }));

/** Impressão digital das linhas, sem depender da ordem: soma dos resumos de cada uma. */
class Fingerprint {
  rows = 0;
  sum = 0n;
  add(line) {
    this.rows++;
    this.sum = BigInt.asUintN(128, this.sum + BigInt(`0x${createHash('sha256').update(line).digest('hex').slice(0, 32)}`));
  }
  value() {
    return { rows: this.rows, sum: this.sum.toString(16) };
  }
}

// ------------------------------------------------------------ COPY pelo driver pg

/** COPY ... TO STDOUT: o servidor manda uma linha por mensagem. */
async function* copyOut(client, sql) {
  const queue = [];
  let size = 0;
  let done = false;
  let failure = null;
  let wake = () => {};
  const socket = client.connection.stream;
  client.query({
    submit: (connection) => connection.query(sql),
    handleCopyData({ chunk }) {
      queue.push(Buffer.from(chunk));
      size += chunk.length;
      if (size > 8 * FRAME) socket.pause();
      wake();
    },
    handleError(error) { failure = error; wake(); },
    handleReadyForQuery() { done = true; wake(); },
    handleRowDescription() {}, handleDataRow() {}, handleCommandComplete() {}, handleEmptyQuery() {}, handlePortalSuspended() {},
  });
  const dropped = (error) => { failure ??= error ?? new Error('A conexão com o banco caiu.'); wake(); };
  client.once('error', dropped);
  client.once('end', dropped);
  try {
    for (;;) {
      if (queue.length) {
        const rows = queue.splice(0);
        size = 0;
        socket.resume();
        yield rows;
      } else if (failure) throw failure;
      else if (done) return;
      else await new Promise((ok) => { wake = ok; });
    }
  } finally {
    client.off('error', dropped);
    client.off('end', dropped);
  }
}

const copyIn = (client, sql, data) => new Promise((ok, fail) => {
  let failure = null;
  client.query({
    submit: (connection) => connection.query(sql),
    handleCopyInResponse(connection) { connection.sendCopyFromChunk(data); connection.endCopyFrom(); },
    handleError(error) { failure = error; fail(error); },
    handleReadyForQuery() { if (!failure) ok(); },
    handleRowDescription() {}, handleDataRow() {}, handleCommandComplete() {}, handleEmptyQuery() {}, handlePortalSuspended() {},
  });
});

/** Fora deste computador, só com conexão criptografada. */
async function connect(url) {
  const target = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname);
  if (target.port === '6543') throw new Error('Use a porta 5432 (sessão): a 6543 não mantém a foto do banco entre as tabelas.');
  target.searchParams.delete('sslmode');
  target.searchParams.delete('pgbouncer');
  const client = new Client({ connectionString: target.href, ssl: local ? false : { rejectUnauthorized: false }, keepAlive: true });
  client.on('error', () => {});
  await client.connect();
  return client;
}

// ------------------------------------------------------------ arquivo

const frame = (type, data) => {
  const head = Buffer.alloc(5);
  head.write(type, 0, 'latin1');
  head.writeUInt32LE(data.length, 1);
  return Buffer.concat([head, data]);
};
const jsonFrame = (type, value) => frame(type, Buffer.from(JSON.stringify(value)));

async function* readFrames(file, password) {
  const size = statSync(file).size;
  const head = Buffer.alloc(HEADER);
  const tag = Buffer.alloc(TAG);
  const fd = openSync(file, 'r');
  readSync(fd, head, 0, HEADER, 0);
  if (size > HEADER + TAG) readSync(fd, tag, 0, TAG, size - TAG);
  closeSync(fd);
  if (size <= HEADER + TAG || !head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Este arquivo não é um backup da Lumina.');
  const decipher = createDecipheriv('aes-256-gcm', keyOf(password, head.subarray(MAGIC.length, MAGIC.length + 16)), head.subarray(MAGIC.length + 16));
  decipher.setAAD(head);
  decipher.setAuthTag(tag);
  const plain = createGunzip();
  const reading = pipeline(createReadStream(file, { start: HEADER, end: size - TAG - 1 }), decipher, plain);
  reading.catch(() => {});
  try {
    let rest = Buffer.alloc(0);
    for await (const chunk of plain) {
      rest = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      while (rest.length >= 5 && rest.length >= 5 + rest.readUInt32LE(1)) {
        const end = 5 + rest.readUInt32LE(1);
        yield { type: rest.toString('latin1', 0, 1), data: rest.subarray(5, end) };
        rest = rest.subarray(end);
      }
    }
    await reading;
    if (rest.length) throw new Error('sobra');
  } catch {
    throw new Error('Senha errada ou arquivo danificado.');
  }
}

/** Confere o selo do arquivo inteiro antes de usar qualquer linha dele. */
async function verifyFile(file, password) {
  let end = null;
  let start = null;
  for await (const { type, data } of readFrames(file, password)) {
    if (type === 'M') start = JSON.parse(data);
    if (type === 'F') end = JSON.parse(data);
  }
  if (!start || !end) throw new Error('Backup incompleto.');
  return { ...start, ...end };
}

// ------------------------------------------------------------ fazer

export async function makeBackup({ url, file, password, log = console.log, migrationsDir = MIGRATIONS }) {
  const client = await connect(url);
  const partial = `${file}.parcial`;
  try {
    await client.query(SESSION);
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const rows = async (sql) => (await client.query(sql)).rows;
    const applied = (await rows(`SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name`)).map((m) => m.name);
    // A estrutura vai junto: o arquivo basta para restaurar, mesmo sem o repositório.
    const migrations = applied.map((name) => {
      const path = join(migrationsDir, name, 'migration.sql');
      if (!existsSync(path)) throw new Error(`A migration ${name} está no banco, mas não nesta pasta. Atualize o repositório (git pull) e rode de novo.`);
      return { name, sql: readFileSync(path, 'utf8') };
    });
    const tables = await tablesOf(rows);
    const [{ taken, version }] = await rows(`SELECT now()::text AS taken, current_setting('server_version') AS version`);
    const structure = await structureOf(rows);
    const sequences = await rows(`SELECT sequencename AS name, last_value::text AS value FROM pg_sequences WHERE schemaname = 'public' AND last_value IS NOT NULL`);
    const totals = {};
    const content = async function* () {
      yield jsonFrame('M', { taken, version, tables: tables.length });
      yield jsonFrame('S', migrations);
      yield jsonFrame('E', { structure, sequences });
      for (const [i, table] of tables.entries()) {
        const print = new Fingerprint();
        yield jsonFrame('T', table);
        let pending = [];
        let size = 0;
        for await (const lines of copyOut(client, `COPY public.${q(table.name)} (${table.columns.map(q).join(', ')}) TO STDOUT`)) {
          for (const line of lines) {
            print.add(line);
            pending.push(line);
            size += line.length;
            if (size >= FRAME) {
              yield frame('D', Buffer.concat(pending));
              pending = [];
              size = 0;
            }
          }
        }
        if (size) yield frame('D', Buffer.concat(pending));
        totals[table.name] = print.value();
        if ((i + 1) % 25 === 0 || i + 1 === tables.length) log(`  ${i + 1} de ${tables.length} tabelas copiadas`);
      }
      yield jsonFrame('F', { totals });
    };
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const head = Buffer.concat([MAGIC, salt, iv]);
    const cipher = createCipheriv('aes-256-gcm', keyOf(password, salt), iv);
    cipher.setAAD(head);
    const output = createWriteStream(partial, { flags: 'wx' });
    await pipeline(Readable.from(content()), createGzip(), cipher, async function* (source) {
      yield head;
      yield* source;
      yield cipher.getAuthTag();
    }, output);
    await client.query('ROLLBACK');
    renameSync(partial, file);
    return { tables: tables.length, rows: Object.values(totals).reduce((sum, t) => sum + t.rows, 0), bytes: statSync(file).size };
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  } finally {
    await client.end().catch(() => {});
  }
}

// ------------------------------------------------------------ restaurar

const PRISMA_TABLE = `CREATE TABLE "_prisma_migrations" ("id" VARCHAR(36) PRIMARY KEY NOT NULL, "checksum" VARCHAR(64) NOT NULL, "finished_at" TIMESTAMPTZ, "migration_name" VARCHAR(255) NOT NULL, "logs" TEXT, "rolled_back_at" TIMESTAMPTZ, "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(), "applied_steps_count" INTEGER NOT NULL DEFAULT 0)`;

/** `target`: { exec, rows, load(tabela, dados), read(tabela) }. Devolve o que ficou diferente do backup. */
async function restoreInto(target, file, password, log) {
  let expected = null;
  let table = null;
  let totals = null;
  let done = 0;
  for await (const { type, data } of readFrames(file, password)) {
    if (type === 'S') {
      await target.exec(PRISMA_TABLE);
      for (const m of JSON.parse(data)) {
        try {
          await target.exec(m.sql);
        } catch (error) {
          throw new Error(`Migration ${m.name}: ${error.message}`);
        }
      }
      await target.exec(SESSION);
      await target.exec(`SET session_replication_role = replica`);
      // Algumas migrations já inserem linhas; valem as do backup.
      const made = await tablesOf(target.rows);
      await target.exec(`TRUNCATE ${made.map((t) => `public.${q(t.name)}`).join(', ')}`);
      log('  estrutura recriada');
    } else if (type === 'E') {
      expected = JSON.parse(data);
    } else if (type === 'T') {
      table = JSON.parse(data);
      if (++done % 25 === 0) log(`  ${done} tabelas restauradas`);
    } else if (type === 'D') {
      await target.load(table, data);
    } else if (type === 'F') {
      totals = JSON.parse(data).totals;
    }
  }
  for (const s of expected.sequences) await target.exec(`SELECT setval('public.${q(s.name)}', ${BigInt(s.value)})`);
  await target.exec('SET session_replication_role = origin');
  // Em produção a proteção por linha (RLS) está ligada em todas as tabelas, mas nem
  // sempre por migration. Sem ela, a API pública do Supabase exporia a tabela.
  for (const entry of expected.structure['acesso por linha']) {
    const [name, on, forced] = entry.split(' ');
    if (on === 't') await target.exec(`ALTER TABLE public.${q(name)} ENABLE ROW LEVEL SECURITY`);
    if (forced === 't') await target.exec(`ALTER TABLE public.${q(name)} FORCE ROW LEVEL SECURITY`);
  }

  log('  conferindo linha por linha');
  const problems = [];
  const tables = await tablesOf(target.rows);
  for (const [name, want] of Object.entries(totals)) {
    const made = tables.find((t) => t.name === name);
    const print = new Fingerprint();
    if (made) for await (const line of target.read(made)) print.add(line);
    const got = print.value();
    if (!made) problems.push(`tabela ${name}: não existe`);
    else if (got.rows !== want.rows) problems.push(`tabela ${name}: ${got.rows} linhas em vez de ${want.rows}`);
    else if (got.sum !== want.sum) problems.push(`tabela ${name}: conteúdo diferente`);
  }
  const structure = await structureOf(target.rows);
  for (const [part, want] of Object.entries(expected.structure)) {
    for (const x of want) if (!structure[part].includes(x)) problems.push(`${part}: falta ${x.slice(0, 160)}`);
    for (const x of structure[part]) if (!want.includes(x)) problems.push(`${part}: a mais ${x.slice(0, 160)}`);
  }
  return { tables: Object.keys(totals).length, rows: Object.values(totals).reduce((sum, t) => sum + t.rows, 0), problems };
}

const pageRange = (table, from) => `COPY (SELECT ${table.columns.map(q).join(', ')} FROM public.${q(table.name)} WHERE ctid >= '(${from},0)' AND ctid < '(${from + PAGES},0)') TO`;
const pagesOf = async (rows, table) => Number((await rows(`SELECT pg_relation_size('public.${q(table.name)}') / 8192 AS n`))[0].n);

/** Banco temporário dentro do Node. A pasta some no fim, dê certo ou não. */
export async function testRestore({ file, password, log = console.log, tempRoot = resolve(file, '..') }) {
  await verifyFile(file, password);
  const { PGlite } = await import('@electric-sql/pglite');
  const { unaccent } = await import('@electric-sql/pglite/contrib/unaccent');
  const dir = mkdtempSync(join(tempRoot, 'teste-temporario-'));
  let db = null;
  const cleanup = () => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  const interrupted = () => { try { cleanup(); } finally { process.exit(130); } };
  process.once('SIGINT', interrupted);
  try {
    db = await PGlite.create(join(dir, 'pg'), { extensions: { unaccent }, relaxedDurability: true });
    const rows = async (sql) => (await db.query(sql)).rows;
    return await restoreInto({
      exec: (sql) => db.exec(sql),
      rows,
      load: (table, data) => db.query(`COPY public.${q(table.name)} (${table.columns.map(q).join(', ')}) FROM '/dev/blob'`, [], { blob: new Blob([data]) }),
      async *read(table) {
        const pages = await pagesOf(rows, table);
        for (let from = 0; from < pages; from += PAGES) {
          const { blob } = await db.query(`${pageRange(table, from)} '/dev/blob'`);
          const data = Buffer.from(await blob.arrayBuffer());
          // No formato de texto do COPY, quebra de linha dentro de um valor vira \n escapado.
          for (let at = 0; at < data.length; ) {
            const end = data.indexOf(10, at) + 1 || data.length;
            yield data.subarray(at, end);
            at = end;
          }
        }
      },
    }, file, password, log);
  } finally {
    await db?.close().catch(() => {});
    cleanup();
    process.off('SIGINT', interrupted);
  }
}

/** Restauração de verdade. Só aceita banco vazio, para nunca apagar dados. */
export async function restoreBackup({ file, password, url, log = console.log }) {
  await verifyFile(file, password);
  const client = await connect(url);
  try {
    const rows = async (sql) => (await client.query(sql)).rows;
    const [{ n }] = await rows(`SELECT count(*)::int AS n FROM pg_class c WHERE ${USER_TABLES}`);
    if (n) throw new Error(`O banco de destino já tem ${n} tabelas. Crie um banco vazio: este comando não apaga nada.`);
    return await restoreInto({
      exec: (sql) => client.query(sql),
      rows,
      load: (table, data) => copyIn(client, `COPY public.${q(table.name)} (${table.columns.map(q).join(', ')}) FROM STDIN`, data),
      async *read(table) {
        for await (const lines of copyOut(client, `COPY public.${q(table.name)} (${table.columns.map(q).join(', ')}) TO STDOUT`)) yield* lines;
      },
    }, file, password, log);
  } finally {
    await client.end().catch(() => {});
  }
}

// ------------------------------------------------------------ linha de comando

let piped = null;
/** No terminal, a senha não aparece. Sem terminal, vem uma por linha na entrada. */
async function askPassword(label) {
  if (!process.stdin.isTTY) {
    piped ??= createInterface({ input: process.stdin })[Symbol.asyncIterator]();
    return (await piped.next()).value ?? '';
  }
  process.stdout.write(label);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  return new Promise((ok) => {
    let text = '';
    const onData = (input) => {
      for (const char of input) {
        if (char === '\u0003') { process.stdout.write('\n'); process.exit(130); }
        if (char === '\r' || char === '\n') {
          process.stdin.off('data', onData);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write('\n');
          return ok(text);
        }
        if (char === '\u007f' || char === '\b') text = text.slice(0, -1);
        else if (char >= ' ') text += char;
      }
    };
    process.stdin.on('data', onData);
  });
}

function report({ tables, rows, problems }) {
  if (!problems.length) return console.log(`\nRestauração conferida: ${tables} tabelas e ${rows.toLocaleString('pt-BR')} linhas iguais às do backup.`);
  console.log(`\nATENÇÃO: a restauração ficou diferente em ${problems.length} ponto(s):`);
  for (const p of problems.slice(0, 30)) console.log(`  - ${p}`);
  process.exitCode = 1;
}

async function main([command, ...args]) {
  const folderAt = args.indexOf('--pasta');
  const folder = resolve(folderAt >= 0 ? args.splice(folderAt, 2)[1] : process.env.BACKUP_DIR || join(ROOT, '..', '..', 'LUMINA-backups'));
  if (command === 'fazer') {
    if (!process.env.DATABASE_URL && !process.env.DIRECT_URL) process.loadEnvFile(join(ROOT, '.env'));
    console.log('A senha protege o arquivo. Sem ela, ninguém abre o backup, nem você: anote num lugar seguro.');
    const password = await askPassword(`Crie uma senha (mínimo de ${MIN_PASSWORD} caracteres): `);
    if (password.length < MIN_PASSWORD) throw new Error(`A senha precisa de pelo menos ${MIN_PASSWORD} caracteres.`);
    if (password !== (await askPassword('Repita a senha: '))) throw new Error('As senhas não são iguais.');
    mkdirSync(folder, { recursive: true });
    const now = new Date();
    const stamp = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace('T', '-').replace(':', 'h');
    const file = join(folder, `lumina-${stamp}.luminabk`);
    if (existsSync(file)) throw new Error(`Já existe ${file}. Espere um minuto e rode de novo.`);
    console.log('\nCopiando o banco (só leitura)');
    const made = await makeBackup({ url: process.env.DIRECT_URL || process.env.DATABASE_URL, file, password });
    console.log(`Backup salvo: ${file} (${mb(made.bytes)})`);
    console.log('\nTestando a restauração num banco temporário');
    report(await testRestore({ file, password }));
    const others = readdirSync(folder).filter((f) => f.endsWith('.luminabk')).length;
    console.log(`Backups nesta pasta: ${others}. Guarde uma cópia deste arquivo fora do computador.`);
  } else if (command === 'testar' && args[0]) {
    const password = await askPassword('Senha do backup: ');
    report(await testRestore({ file: resolve(args[0]), password }));
  } else if (command === 'restaurar' && args[0]) {
    const url = process.env.RESTAURAR_EM_URL;
    if (!url) throw new Error('Defina RESTAURAR_EM_URL com o endereço de um banco vazio.');
    const password = await askPassword('Senha do backup: ');
    report(await restoreBackup({ file: resolve(args[0]), password, url }));
  } else {
    console.log('Uso: node scripts/backup-banco.mjs fazer [--pasta PASTA] | testar ARQUIVO | restaurar ARQUIVO');
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(() => process.exit(), (error) => {
    console.error(`\nNão deu certo: ${error.message}`);
    process.exit(1);
  });
}
