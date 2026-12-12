/**
 * Exclui as questões semente autorais marcadas como oficiais (decisão do
 * usuário em 07/12/2026; relação em scripts/relacao-questoes-semente.mjs).
 *
 *   node scripts/excluir-questoes-semente.mjs            → só backup e contagem (não apaga)
 *   node scripts/excluir-questoes-semente.mjs --excluir 338
 *
 * 1. Grava em .auditoria-dados/ um backup JSON de cada linha afetada: questões,
 *    alternativas, tentativas, progresso, caderno de erros, passos de simulado
 *    adaptativo, vínculos com provas, itens de simulado e planos de nivelamento.
 * 2. Com --excluir N, apaga numa transação e desfaz tudo se o número de
 *    questões não for exatamente N.
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import pg from 'pg';

const flag = process.argv.indexOf('--excluir');
const expected = flag >= 0 ? Number(process.argv[flag + 1]) : null;
if (flag >= 0 && !Number.isInteger(expected)) throw new Error('Informe a quantidade esperada: --excluir 338');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const q = async (sql, params = []) => (await client.query(sql, params)).rows;

const CANDIDATES = `
  SELECT q.id FROM questions q
   WHERE q.workspace_id = (SELECT w.id FROM workspaces w JOIN institutions i ON i.id = w.institution_id WHERE i.email = 'banco@lumina.app' LIMIT 1)
     AND q.source_type = 'OFFICIAL'
     AND q.source_id LIKE 'lumina-bank-%'
     AND q.source_name = 'Lumina'
     AND NOT (coalesce(q.metadata, '{}'::jsonb) ? 'sourcePdf')`;

try {
  await client.query('BEGIN');
  const ids = (await q(CANDIDATES)).map((r) => r.id);
  const byIds = (table, column = 'question_id') => q(`SELECT * FROM ${table} WHERE ${column} = ANY($1::uuid[])`, [ids]);
  const backup = {
    createdAt: new Date().toISOString(),
    criterion: CANDIDATES.trim(),
    questions: await q('SELECT * FROM questions WHERE id = ANY($1::uuid[])', [ids]),
    alternatives: await byIds('question_alternatives'),
    attempts: await byIds('question_attempts'),
    progress: await byIds('user_question_progress'),
    errorNotebook: await byIds('error_notebook_entries'),
    adaptiveSteps: await byIds('adaptive_simulation_steps'),
    paperLinks: await byIds('exam_paper_questions'),
    whiteboards: await byIds('whiteboard_notes'),
    revisions: await byIds('question_revisions'),
    assets: (await byIds('question_assets')).map(({ data, ...rest }) => ({ ...rest, dataBase64: Buffer.from(data).toString('base64') })),
    // SET NULL: guardados para refazer o vínculo se for preciso.
    simulationItems: await q('SELECT id, question_id FROM simulation_items WHERE question_id = ANY($1::uuid[])', [ids]),
    flashcards: await q('SELECT id, source_question_id FROM flashcards WHERE source_question_id = ANY($1::uuid[])', [ids]),
    answerKeyItems: await q('SELECT id, question_id FROM answer_key_items WHERE question_id = ANY($1::uuid[])', [ids]),
    scanResults: await q('SELECT id, question_id FROM question_scan_results WHERE question_id = ANY($1::uuid[])', [ids]),
    levelingPlans: await q(
      `SELECT DISTINCT lp.id, lp.status, lp.created_at, u.email AS student_email, lp.steps
         FROM leveling_plans lp JOIN users u ON u.id = lp.student_id, jsonb_array_elements(lp.steps) step, jsonb_array_elements_text(step->'questionIds') qid
        WHERE qid = ANY($1::text[])`,
      [ids],
    ),
  };
  mkdirSync('.auditoria-dados', { recursive: true });
  const file = `.auditoria-dados/backup-questoes-semente-${backup.createdAt.replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify(backup, null, 1));
  const counts = Object.fromEntries(Object.entries(backup).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
  console.log('Backup:', file);
  console.log(counts);
  console.log('Planos de nivelamento citados:', backup.levelingPlans.map((p) => ({ id: p.id, status: p.status, aluno: p.student_email })));

  if (expected === null) {
    await client.query('ROLLBACK');
    console.log('Nada apagado (rode com --excluir N para apagar).');
  } else {
    if (ids.length !== expected) throw new Error(`Esperava ${expected} questões e encontrei ${ids.length}. Nada foi apagado.`);
    const deleted = await client.query('DELETE FROM questions WHERE id = ANY($1::uuid[])', [ids]);
    if (deleted.rowCount !== expected) throw new Error(`Apagaria ${deleted.rowCount}, esperava ${expected}. Desfeito.`);
    const [left] = await q(`SELECT count(*)::int AS n FROM (${CANDIDATES}) c`);
    if (left.n !== 0) throw new Error('Sobraram candidatas. Desfeito.');
    await client.query('COMMIT');
    console.log(`Apagadas: ${deleted.rowCount} questões (e o que dependia delas em cascata).`);
  }
} catch (error) {
  await client.query('ROLLBACK').catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
