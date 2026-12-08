/**
 * Relação das questões semente do banco central marcadas como OFICIAIS sem
 * origem oficial comprovada. SÓ LEITURA.
 *
 *   node scripts/relacao-questoes-semente.mjs
 *
 * Roda numa transação READ ONLY. Uma questão do banco é candidata quando
 * veio do seed autoral (source_id "lumina-bank-…", fonte "Lumina") e está
 * marcada como OFFICIAL: o seed atribuiu a ela uma banca (VUNESP, UFPR…)
 * sem que seja daquela prova. As do INEP (source_id "enem…") ficam.
 *
 * Grava a lista e o impacto da exclusão em .auditoria-dados/ (fora do git).
 * A exclusão é outro passo, com backup e confirmação.
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import pg from 'pg';

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query('BEGIN TRANSACTION READ ONLY');
const q = async (sql, params = []) => (await client.query(sql, params)).rows;

try {
  const [bank] = await q(`
    SELECT w.id FROM workspaces w JOIN institutions i ON i.id = w.institution_id
    WHERE i.email = 'banco@lumina.app' LIMIT 1`);
  if (!bank) throw new Error('Banco central não encontrado.');

  const [totals] = await q(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE source_type = 'OFFICIAL')::int AS official,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM exam_paper_questions epq WHERE epq.question_id = q.id))::int AS linked_to_paper,
            count(*) FILTER (WHERE metadata ? 'sourcePdf')::int AS with_pdf,
            count(*) FILTER (WHERE source_id IS NOT NULL)::int AS with_source_id
       FROM questions q WHERE q.workspace_id = $1`,
    [bank.id],
  );

  const candidates = await q(
    `SELECT q.id, q.subject, q.topic, q.exam, q.year, q.exam_number, q.source_name, q.created_at,
            left(regexp_replace(q.stem, '\\s+', ' ', 'g'), 140) AS stem,
            (SELECT count(*) FROM question_attempts a WHERE a.question_id = q.id)::int AS attempts,
            (SELECT count(*) FROM user_question_progress p WHERE p.question_id = q.id)::int AS progress,
            (SELECT count(*) FROM error_notebook_entries e WHERE e.question_id = q.id)::int AS error_notebook,
            (SELECT count(*) FROM whiteboard_notes n WHERE n.question_id = q.id)::int AS whiteboards,
            (SELECT count(*) FROM adaptive_simulation_steps s WHERE s.question_id = q.id)::int AS adaptive_steps,
            (SELECT count(*) FROM simulation_items si WHERE si.question_id = q.id)::int AS simulation_items,
            (SELECT count(*) FROM flashcards f WHERE f.source_question_id = q.id)::int AS flashcards,
            (SELECT count(*) FROM answer_key_items k WHERE k.question_id = q.id)::int AS answer_key_items,
            (SELECT count(*) FROM question_scan_results r WHERE r.question_id = q.id)::int AS scan_results,
            (SELECT count(*) FROM exam_paper_questions epq WHERE epq.question_id = q.id)::int AS paper_links,
            (SELECT count(*) FROM question_alternatives qa WHERE qa.question_id = q.id)::int AS alternatives
       FROM questions q
      WHERE q.workspace_id = $1
        AND q.source_type = 'OFFICIAL'
        AND q.source_id LIKE 'lumina-bank-%'
        AND q.source_name = 'Lumina'
        AND NOT (coalesce(q.metadata, '{}'::jsonb) ? 'sourcePdf')
      ORDER BY q.subject, q.topic, q.created_at`,
    [bank.id],
  );

  const ids = candidates.map((c) => c.id);
  const levelingPlans = ids.length
    ? await q(
        `SELECT count(DISTINCT lp.id)::int AS plans
           FROM leveling_plans lp, jsonb_array_elements(lp.steps) step, jsonb_array_elements_text(step->'questionIds') qid
          WHERE qid = ANY($1::text[])`,
        [ids],
      )
    : [{ plans: 0 }];

  const sum = (key) => candidates.reduce((total, c) => total + c[key], 0);
  const impact = {
    questions: candidates.length,
    // Apagadas junto (cascata):
    attempts: sum('attempts'),
    progress: sum('progress'),
    errorNotebook: sum('error_notebook'),
    whiteboards: sum('whiteboards'),
    adaptiveSteps: sum('adaptive_steps'),
    paperLinks: sum('paper_links'),
    alternatives: sum('alternatives'),
    // Ficam, sem a questão (SET NULL):
    simulationItems: sum('simulation_items'),
    flashcards: sum('flashcards'),
    answerKeyItems: sum('answer_key_items'),
    scanResults: sum('scan_results'),
    // Planos de nivelamento que citam alguma delas (JSON, sem chave estrangeira):
    levelingPlans: levelingPlans[0].plans,
  };
  const bySubject = Object.entries(candidates.reduce((acc, c) => ({ ...acc, [c.subject]: (acc[c.subject] ?? 0) + 1 }), {}));

  mkdirSync('.auditoria-dados', { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  writeFileSync(`.auditoria-dados/questoes-semente-${stamp}.json`, JSON.stringify({ bankWorkspaceId: bank.id, totals, impact, candidates }, null, 2));
  const csv = ['id;disciplina;assunto;exame;ano;numero;fonte;criada;tentativas;em_prova;enunciado']
    .concat(candidates.map((c) => [c.id, c.subject, c.topic, c.exam, c.year ?? '', c.exam_number ?? '', c.source_name, c.created_at.toISOString().slice(0, 10), c.attempts, c.paper_links, `"${c.stem.replace(/"/g, '""')}"`].join(';')))
    .join('\n');
  writeFileSync(`.auditoria-dados/questoes-semente-${stamp}.csv`, csv);

  console.log(JSON.stringify({ totals, impact, bySubject }, null, 2));
  console.log(`Lista em .auditoria-dados/questoes-semente-${stamp}.csv`);
} finally {
  await client.query('ROLLBACK');
  await client.end();
}
