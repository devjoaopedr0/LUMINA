/**
 * Preenche a habilidade (H1 a H30) das questões do ENEM com a oficial do Inep
 * (docs/HABILIDADES_ENEM.md). Fonte: src/questions/enem-skills/official-skills-<ano>.json.
 *
 *   node scripts/habilidades-oficiais.mjs 2025                      → só compara (não grava)
 *   node scripts/habilidades-oficiais.mjs 2025 --gravar 551         → backup e gravação
 *   node scripts/habilidades-oficiais.mjs 2025 --desfazer <backup>  → volta ao que era
 *
 * - Só questão publicada, achada pelo lugar dela no caderno azul (na PPL até
 *   2015, no branco e no cinza) e com o mesmo gabarito do Inep. Classificação manual (professor ou gestão) nunca muda.
 * - A gravação é uma transação só: se o total não for o informado, nada muda.
 */
import 'dotenv/config';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';

const [year, ...args] = process.argv.slice(2);
const option = (name) => (args.includes(name) ? (args[args.indexOf(name) + 1] ?? '') : null);
const expected = option('--gravar') === null ? null : Number(option('--gravar'));
const undoFile = option('--desfazer');
if (!/^20\d\d$/.test(year ?? '')) throw new Error('Informe o ano: node scripts/habilidades-oficiais.mjs 2025');
if (expected !== null && (!Number.isInteger(expected) || expected < 1)) throw new Error('Informe a quantidade esperada: --gravar 551');
if (undoFile !== null && (expected !== null || !undoFile)) throw new Error('Use --desfazer sozinho, com o arquivo de backup.');

const official = JSON.parse(readFileSync(new URL(`../src/questions/enem-skills/official-skills-${year}.json`, import.meta.url), 'utf8'));
const slot = (application, number, language) => [application, number, language ?? ''].join('|');
const bySlot = new Map(official.items.map((item) => [slot(item.application, item.number, item.language), item]));
const applicationOf = (edition) => (/^PPL/i.test(edition) ? 'PPL' : /^bel[eé]m/i.test(edition) ? 'BELEM' : 'REGULAR');
// Língua estrangeira: 91 a 95 até 2016 (2009 não teve), 1 a 5 desde 2017.
const isLanguageSlot = (number) => (Number(year) >= 2017 ? number <= 5 : Number(year) >= 2010 && number >= 91 && number <= 95);
const languageOf = (edition, number) => (!isLanguageSlot(number) ? null : /·\s*esp/i.test(edition) ? 'ESPANHOL' : 'INGLES');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query(expected === null && undoFile === null ? 'BEGIN READ ONLY' : 'BEGIN');

  if (undoFile !== null) {
    const { rows } = JSON.parse(readFileSync(undoFile, 'utf8'));
    let restored = 0;
    for (const row of rows) {
      // Quem foi classificado à mão depois da gravação fica como está.
      const done = await client.query(
        `UPDATE questions SET enem_skill = $2, enem_skill_origin = $3, enem_skill_validated = $4, enem_skill_note = $5
          WHERE id = $1 AND enem_skill_origin = 'INEP'`,
        [row.id, row.enem_skill, row.enem_skill_origin, row.enem_skill_validated, row.enem_skill_note],
      );
      restored += done.rowCount;
    }
    await client.query('COMMIT');
    console.log(`Desfeito: ${restored} de ${rows.length} questões voltaram ao que eram.`);
  } else {
    const { rows } = await client.query(
      `SELECT p.edition, l.number, q.id, q.enem_skill, q.enem_skill_origin, q.enem_skill_validated, q.enem_skill_note,
              (SELECT array_agg(a.position) FROM question_alternatives a WHERE a.question_id = q.id AND a.is_correct) AS correct
         FROM exam_papers p
         JOIN exams e ON e.id = p.exam_id
         JOIN exam_paper_questions l ON l.paper_id = p.id
         JOIN questions q ON q.id = l.question_id
        WHERE e.name ILIKE 'enem%' AND p.year = $1 AND (p.edition ILIKE '%azul%' OR (p.year <= 2015 AND p.edition ~* '^PPL.*(branco|cinza)')) AND q.status = 'PUBLISHED'
        ORDER BY p.edition, l.number`,
      [Number(year)],
    );
    const summary = { publicadas: rows.length, preencher: 0, trocarDaIA: 0, jaIguais: 0, manuaisMantidas: 0, semOficial: 0, gabaritoDiferente: 0 };
    const changes = new Map();
    for (const row of rows) {
      const item = bySlot.get(slot(applicationOf(row.edition), row.number, languageOf(row.edition, row.number)));
      const key = row.correct?.length === 1 ? 'ABCDE'[row.correct[0] - 1] : null;
      if (!item) summary.semOficial += 1;
      else if (item.key !== key) {
        summary.gabaritoDiferente += 1;
        console.log(`Gabarito diferente, fica de fora: ${row.edition}, questão ${row.number} (nosso ${key}, Inep ${item.key})`);
      } else if (row.enem_skill_origin === 'MANUAL') summary.manuaisMantidas += 1;
      else if (row.enem_skill === item.skill && row.enem_skill_origin === 'INEP') summary.jaIguais += 1;
      else {
        summary[row.enem_skill ? 'trocarDaIA' : 'preencher'] += 1;
        changes.set(row.id, { row, skill: item.skill });
      }
    }
    console.log(summary);

    if (expected === null) {
      await client.query('ROLLBACK');
      console.log(`Nada gravado. Para gravar: --gravar ${changes.size}`);
    } else {
      if (changes.size !== expected) throw new Error(`Esperava ${expected} questões e encontrei ${changes.size}. Nada foi gravado.`);
      mkdirSync('.auditoria-dados', { recursive: true });
      const file = `.auditoria-dados/backup-habilidades-${year}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      writeFileSync(file, JSON.stringify({ year, rows: [...changes.values()].map(({ row }) => row) }, null, 1));
      const entries = [...changes].map(([id, { skill }]) => ({ id, skill }));
      const done = await client.query(
        `UPDATE questions q SET enem_skill = d.skill, enem_skill_origin = 'INEP', enem_skill_validated = true, enem_skill_note = NULL
           FROM jsonb_to_recordset($1::jsonb) AS d(id uuid, skill text)
          WHERE q.id = d.id AND q.enem_skill_origin IS DISTINCT FROM 'MANUAL'`,
        [JSON.stringify(entries)],
      );
      if (done.rowCount !== expected) throw new Error(`Gravaria ${done.rowCount}, esperava ${expected}. Desfeito.`);
      await client.query('COMMIT');
      console.log(`Gravadas: ${done.rowCount}. Backup: ${file}`);
    }
  }
} catch (error) {
  await client.query('ROLLBACK').catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
