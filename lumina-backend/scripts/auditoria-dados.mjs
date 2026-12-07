/**
 * Auditoria de dados de teste, demonstração e não oficiais. SÓ LEITURA.
 *
 *   node scripts/auditoria-dados.mjs
 *
 * Roda numa transação READ ONLY: não apaga nem altera nada. Classifica cada
 * registro como oficial, teste, demonstração ou não verificado e grava a
 * relação em .auditoria-dados/ (fora do git, porque tem e-mails).
 * A exclusão, quando aprovada, é outro passo, com backup antes.
 */
import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'node:fs';
import pg from 'pg';

/** Contas documentadas em docs/USUARIOS_DE_TESTE.md: decisão de 12/2026 é mantê-las. */
const TEST_ACCOUNTS = new Set([
  'aluno.teste@lumina.dev', 'professor.teste@lumina.dev', 'diretor.teste@lumina.dev', 'coordenador.teste@lumina.dev',
  'professor.escola.teste@lumina.dev', 'aluno.escola.teste@lumina.dev', 'admin.teste@lumina.dev',
]);
/** Contas de sistema: não são de teste (o banco de questões e o acervo dependem delas). */
const SYSTEM_ACCOUNTS = new Set(['admin@lumina.app']);
const DEMO_ACCOUNTS = new Set(['demo@lumina.app']);
const SUSPECT = /(^|[^a-z])(teste?s?|test|demo|fake|falso|exemplo|example|asdf|qwe|lorem|xxx|aaa|foo|bar|dummy|mailinator|yopmail|tempmail)([^a-z]|$)/i;

export function classifyEmail(email, name = '') {
  const e = email.toLowerCase();
  if (SYSTEM_ACCOUNTS.has(e)) return 'oficial (sistema)';
  if (DEMO_ACCOUNTS.has(e) || e.endsWith('@demo.lumina.dev')) return 'demonstração';
  if (TEST_ACCOUNTS.has(e) || e.endsWith('@lumina.dev')) return 'teste';
  // Domínio da Lumina fora das contas de sistema: criadas por validações, mas sem registro.
  if (e.endsWith('@lumina.app')) return 'não verificado';
  if (SUSPECT.test(e) || SUSPECT.test(name)) return 'não verificado';
  return 'oficial';
}
export const classifyName = (name) => (/demonstra/i.test(name) ? 'demonstração' : SUSPECT.test(name) ? 'teste ou não verificado' : 'oficial');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query('BEGIN TRANSACTION READ ONLY');
const q = async (sql) => (await client.query(sql)).rows;

const users = await q(`
  SELECT u.id, u.email, u.account_type, u.status, u.email_verified, u.created_at,
         coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'') AS name,
         (SELECT count(*) FROM question_attempts a WHERE a.user_id = u.id)::int AS attempts,
         (SELECT count(*) FROM simulation_submissions s WHERE s.user_id = u.id)::int AS submissions,
         (SELECT count(*) FROM essays e WHERE e.user_id = u.id)::int AS essays,
         (SELECT count(*) FROM subscriptions s WHERE s.user_id = u.id)::int AS subscriptions
  FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id ORDER BY u.created_at`);
const institutions = await q(`SELECT i.id, i.name, i.email, i.status, i.created_at,
  (SELECT count(*) FROM workspace_members m WHERE m.workspace_id = w.id)::int AS members
  FROM institutions i LEFT JOIN workspaces w ON w.institution_id = i.id ORDER BY i.created_at`);
const classes = await q(`SELECT c.id, c.name, c.created_at, w.name AS workspace,
  (SELECT count(*) FROM class_members m WHERE m.class_id = c.id)::int AS students
  FROM classes c JOIN workspaces w ON w.id = c.workspace_id ORDER BY c.created_at`);
const groups = await q(`SELECT g.id, g.name, g.created_at FROM study_groups g ORDER BY g.created_at`);
const questionsBy = await q(`SELECT q.created_by AS user_id, q.source_type, count(*)::int AS n FROM questions q WHERE q.created_by IS NOT NULL GROUP BY 1,2`);
const suspectQuestions = await q(`SELECT q.id, q.source_type, left(q.stem, 90) AS stem, q.created_at FROM questions q
  WHERE q.stem ~* '(lorem ipsum|^\s*(teste?|test)\b|asdf|questão de teste|pergunta teste)' ORDER BY q.created_at`);
const simulationsBy = await q(`SELECT s.created_by AS user_id, count(*)::int AS n FROM simulations s WHERE s.created_by IS NOT NULL GROUP BY 1`).catch(() => []);
const interest = await q(`SELECT id, email, created_at FROM interest_signups ORDER BY created_at`);
const trials = await q(`SELECT id, email, first_name || ' ' || last_name AS name, status, created_at FROM trial_requests ORDER BY created_at`);
await client.query('ROLLBACK');
await client.end();

const byUser = (rows) => Object.fromEntries(rows.map((r) => [r.user_id, r]));
const qBy = {};
for (const r of questionsBy) qBy[r.user_id] = (qBy[r.user_id] ?? 0) + r.n;
const sBy = byUser(simulationsBy);

const classified = users.map((u) => ({ ...u, name: u.name.trim(), questionsCreated: qBy[u.id] ?? 0, simulationsCreated: sBy[u.id]?.n ?? 0, category: classifyEmail(u.email, u.name) }));
const count = (rows) => rows.reduce((acc, r) => ({ ...acc, [r.category]: (acc[r.category] ?? 0) + 1 }), {});
const withCat = (rows, f) => rows.map((r) => ({ ...r, category: f(r) }));

/** Escola pelo e-mail; o espaço pessoal do professor ("Turmas de <e-mail>") pelo e-mail do professor. */
function workspaceCategory(r) {
  if (r.email === 'banco@lumina.app') return 'oficial (sistema)';
  const owner = /^Turmas de (\S+@\S+)$/.exec(r.name)?.[1];
  if (owner) return classifyEmail(owner);
  const byEmail = classifyEmail(r.email);
  return byEmail === 'oficial' ? classifyName(r.name) : byEmail;
}

const result = {
  generatedAt: new Date().toISOString(),
  users: { totals: count(classified), rows: classified },
  institutions: withCat(institutions, workspaceCategory),
  classes: withCat(classes, (r) => {
    const inst = institutions.find((i) => i.name === r.workspace);
    const fromWorkspace = inst ? workspaceCategory(inst) : classifyName(r.workspace);
    return fromWorkspace === 'oficial' ? classifyName(r.name) : fromWorkspace;
  }),
  studyGroups: withCat(groups, (r) => classifyName(r.name)),
  suspectQuestions,
  interestSignups: withCat(interest, (r) => classifyEmail(r.email)),
  trialRequests: withCat(trials, (r) => classifyEmail(r.email, r.name)),
};
mkdirSync('.auditoria-dados', { recursive: true });
const stamp = result.generatedAt.slice(0, 10);
writeFileSync(`.auditoria-dados/auditoria-${stamp}.json`, JSON.stringify(result, null, 2));

// Resumo sem e-mails, para o relatório.
const summary = {
  users: result.users.totals,
  institutions: count(result.institutions),
  classes: count(result.classes),
  studyGroups: count(result.studyGroups),
  suspectQuestions: result.suspectQuestions.length,
  interestSignups: count(result.interestSignups),
  trialRequests: count(result.trialRequests),
};
console.log(JSON.stringify(summary, null, 2));
