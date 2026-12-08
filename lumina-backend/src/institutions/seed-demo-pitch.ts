/**
 * Dados FICTÍCIOS para a gravação da demo (pitch). Ambiente de desenvolvimento.
 *
 *   npm run build && LUMINA_ALLOW_TEST_DATA=1 npm run seed:demo-pitch      (com o backend rodando em :3001)
 *
 * Cria o "Colégio Horizonte (demonstração)" com direção, coordenação, uma
 * professora de Matemática e duas turmas (3º A com 14 alunos, 3º B com 12),
 * todos com nomes inventados e e-mails @demo.lumina.dev. A professora cria
 * simulados de várias disciplinas e cada aluno responde pela própria API —
 * assim domínio por assunto, alertas e indicadores são calculados pelo
 * sistema de verdade. As datas das entregas são espalhadas por ~2 meses.
 *
 * Perfis pensados para a demo: alunos fortes e fracos, dois inativos (sem
 * nada há mais de 7 dias), um com sequência de erros e a turma B mais fraca.
 * Idempotente: reexecutar não duplica contas, simulados nem entregas.
 *
 * Informe a senha de todas as contas na variável DEMO_PASSWORD.
 */
import { assertTestDataAllowed } from '../common/test-data';
import { join } from 'node:path';
import * as bcrypt from 'bcrypt';
import { ConfigService } from '@nestjs/config';
import { Prisma, WorkspaceMemberStatus, WorkspaceType } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CURRENT_TERMS_VERSION } from '../common/legal';
import { QUESTION_BANK_INSTITUTION_EMAIL } from '../questions/question-access.service';
import { InstitutionsService, ROLE_ALUNO, ROLE_COORDENADOR, ROLE_PROFESSOR } from './institutions.service';

/** Preenchida em main(), depois de carregar o .env. */
let demoPassword = '';
const API = process.env.DEMO_API_URL ?? 'http://localhost:3001';
const INSTITUTION = { name: 'Colégio Horizonte (demonstração)', email: 'horizonte@demo.lumina.dev' };
const DAY = 24 * 3600_000;

type AccountType = 'STUDENT_INSTITUTION' | 'TEACHER' | 'COORDINATOR' | 'DIRECTOR';
interface DemoUser { email: string; firstName: string; lastName: string; accountType: AccountType; teacherSubject?: string }

export const DEMO_STAFF = {
  director: { email: 'diretora@demo.lumina.dev', firstName: 'Helena', lastName: 'Prado', accountType: 'DIRECTOR' },
  coordinator: { email: 'coordenacao@demo.lumina.dev', firstName: 'Ricardo', lastName: 'Menezes', accountType: 'COORDINATOR' },
  teacher: { email: 'professora@demo.lumina.dev', firstName: 'Camila', lastName: 'Rocha', accountType: 'TEACHER', teacherSubject: 'Matemática' },
} satisfies Record<string, DemoUser>;

/** Habilidade base de cada aluno (0–1) e papel na demo. */
const CLASS_A: Array<[string, string, number, ('inactive' | 'streak')?]> = [
  ['Marina', 'Costa', 0.74], ['Lucas', 'Ferreira', 0.82], ['Beatriz', 'Lima', 0.66], ['Gabriel', 'Souza', 0.58],
  ['Isabela', 'Martins', 0.88], ['Pedro', 'Almeida', 0.49, 'streak'], ['Larissa', 'Gomes', 0.71], ['Rafael', 'Barbosa', 0.62],
  ['Júlia', 'Ribeiro', 0.79], ['Thiago', 'Carvalho', 0.44, 'inactive'], ['Sofia', 'Araújo', 0.85], ['Matheus', 'Pereira', 0.55],
  ['Laura', 'Teixeira', 0.68], ['Enzo', 'Nascimento', 0.61],
];
const CLASS_B: Array<[string, string, number, ('inactive' | 'streak')?]> = [
  ['Ana', 'Cardoso', 0.57], ['Bruno', 'Dias', 0.46], ['Clara', 'Moreira', 0.64], ['Davi', 'Castro', 0.39, 'inactive'],
  ['Eduarda', 'Pinto', 0.53], ['Felipe', 'Rezende', 0.6], ['Giovana', 'Freitas', 0.72], ['Henrique', 'Lopes', 0.48],
  ['Yasmin', 'Monteiro', 0.51], ['João', 'Vieira', 0.66], ['Lívia', 'Batista', 0.43], ['Miguel', 'Correia', 0.58],
];

/** Simulados (disciplina → quantidade) e quantos dias atrás foram entregues. */
const SIMULATIONS: Array<{ title: string; daysAgo: number; mix: Record<string, number> }> = [
  { title: 'Diagnóstico inicial', daysAgo: 52, mix: { 'Matemática': 5, 'Língua Portuguesa': 3, 'Biologia': 2 } },
  { title: 'Simulado 1 — Matemática', daysAgo: 26, mix: { 'Matemática': 10 } },
  { title: 'Simulado 2 — Ciências da Natureza', daysAgo: 18, mix: { 'Física': 4, 'Química': 3, 'Biologia': 3 } },
  { title: 'Simulado 3 — Linguagens e Humanas', daysAgo: 10, mix: { 'Língua Portuguesa': 5, 'História': 3, 'Geografia': 2 } },
  { title: 'Simulado 4 — Revisão geral', daysAgo: 3, mix: { 'Matemática': 5, 'Física': 2, 'Biologia': 2, 'História': 1 } },
];

/** Pseudoaleatório fixo: a demo sai igual toda vez. */
function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function slug(first: string, last: string) {
  return `${first}.${last}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

async function ensureUser(prisma: PrismaService, u: DemoUser) {
  const existing = await prisma.user.findUnique({ where: { email: u.email } });
  const user = existing ?? (await prisma.user.create({
    data: {
      email: u.email,
      passwordHash: await bcrypt.hash(demoPassword, 10),
      emailVerified: true,
      accountType: u.accountType,
      // Aceite já registrado: a gravação não passa pela tela de Termos.
      termsAcceptedAt: new Date(),
      termsVersion: CURRENT_TERMS_VERSION,
      profile: { create: { firstName: u.firstName, lastName: u.lastName, username: slug(u.firstName, u.lastName).replace('.', '_') } },
    },
  }));
  if (u.teacherSubject) {
    await prisma.teacherProfile.upsert({ where: { userId: user.id }, update: {}, create: { userId: user.id, subject: u.teacherSubject } });
  }
  const personal = await prisma.workspaceMember.findFirst({ where: { userId: user.id, workspace: { type: WorkspaceType.PERSONAL } } });
  if (!personal) {
    await prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({ data: { name: `Workspace de ${u.firstName}`, type: WorkspaceType.PERSONAL } });
      const role = await tx.role.create({ data: { workspaceId: ws.id, name: 'Owner', description: 'Cargo padrão do dono do workspace pessoal.', isSystem: true } });
      await tx.workspaceMember.create({ data: { workspaceId: ws.id, userId: user.id, roleId: role.id } });
    });
  }
  return user;
}

/** Chamada à API local; respeita o limite de requisições (espera e repete no 429). */
async function api<T>(path: string, token: string | null, init: RequestInit = {}): Promise<{ status: number; body: T }> {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API + path, { ...init, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    const text = await r.text();
    if (r.status === 429 && attempt < 10) {
      await new Promise((ok) => setTimeout(ok, 15_000));
      continue;
    }
    let body: unknown;
    try { body = JSON.parse(text); } catch { body = text; }
    return { status: r.status, body: body as T };
  }
}

const tokens = new Map<string, string>();
async function login(email: string): Promise<string> {
  const cached = tokens.get(email);
  if (cached) return cached;
  const res = await api<{ accessToken: string }>('/auth/login', null, { method: 'POST', body: JSON.stringify({ email, password: demoPassword }) });
  if (!res.body?.accessToken) throw new Error(`Login falhou para ${email} (${res.status}). O backend está rodando em ${API}?`);
  tokens.set(email, res.body.accessToken);
  return res.body.accessToken;
}

async function main() {
  process.loadEnvFile(join(__dirname, '..', '..', '.env'));
  assertTestDataAllowed('seed:demo-pitch');
  demoPassword = process.env.DEMO_PASSWORD ?? '';
  if (demoPassword.length < 8) throw new Error('Defina DEMO_PASSWORD (mínimo de 8 caracteres).');
  const prisma = new PrismaService({ get: (k: string) => process.env[k] } as unknown as ConfigService);
  try {
    // ---------------------------------------------------------- contas e turmas
    const director = await ensureUser(prisma, DEMO_STAFF.director);
    let institution = await prisma.institution.findUnique({ where: { email: INSTITUTION.email }, include: { workspace: true } });
    if (!institution) {
      institution = await prisma.$transaction((tx) =>
        InstitutionsService.createInTransaction(tx as Prisma.TransactionClient, director.id, { name: INSTITUTION.name, email: INSTITUTION.email } as never),
      );
    }
    const workspaceId = institution.workspace!.id;
    const roles = await prisma.role.findMany({ where: { workspaceId } });
    const roleId = (name: string) => roles.find((r) => r.name === name)!.id;
    const link = async (userId: string, role: string, accountType: AccountType) => {
      await prisma.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId, userId } },
        update: {},
        create: { workspaceId, userId, roleId: roleId(role), status: WorkspaceMemberStatus.ACTIVE },
      });
      await prisma.user.update({ where: { id: userId }, data: { accountType } });
    };
    const coordinator = await ensureUser(prisma, DEMO_STAFF.coordinator);
    await link(coordinator.id, ROLE_COORDENADOR, 'COORDINATOR');
    const teacher = await ensureUser(prisma, DEMO_STAFF.teacher);
    await link(teacher.id, ROLE_PROFESSOR, 'TEACHER');

    const studySubjects = await prisma.studySubject.findMany({ select: { id: true, name: true } });
    const rosters: Array<{ className: string; code: string; students: typeof CLASS_A; offset: number }> = [
      { className: '3º ano A', code: 'HZDEMOA', students: CLASS_A, offset: 0 },
      { className: '3º ano B', code: 'HZDEMOB', students: CLASS_B, offset: -0.06 },
    ];
    const classes: Array<{ id: string; name: string; offset: number; students: Array<{ id: string; email: string; ability: number; role?: string; name: string }> }> = [];
    for (const roster of rosters) {
      const klass =
        (await prisma.class.findFirst({ where: { workspaceId, name: roster.className } })) ??
        (await prisma.class.create({ data: { workspaceId, name: roster.className, joinCode: roster.code, createdBy: teacher.id, coordinatorId: coordinator.id, gradeYear: 3 } }));
      await prisma.classTeacher.upsert({ where: { classId_userId: { classId: klass.id, userId: teacher.id } }, update: {}, create: { classId: klass.id, userId: teacher.id } });
      const students = [];
      for (const [first, last, ability, role] of roster.students) {
        const email = `${slug(first, last)}@demo.lumina.dev`;
        const user = await ensureUser(prisma, { email, firstName: first, lastName: last, accountType: 'STUDENT_INSTITUTION' });
        await link(user.id, ROLE_ALUNO, 'STUDENT_INSTITUTION');
        await prisma.classMember.upsert({ where: { classId_userId: { classId: klass.id, userId: user.id } }, update: {}, create: { classId: klass.id, userId: user.id } });
        students.push({ id: user.id, email, ability, role, name: `${first} ${last}` });
      }
      classes.push({ id: klass.id, name: klass.name, offset: roster.offset, students });
    }

    // ---------------------------------------------------------- questões do banco
    const subjectNames = [...new Set(SIMULATIONS.flatMap((s) => Object.keys(s.mix)))];
    const pool = new Map<string, Array<{ id: string; correct: number; count: number; difficulty: string }>>();
    // Só o banco central é utilizável por qualquer professor.
    const bankInstitution = await prisma.institution.findUnique({ where: { email: QUESTION_BANK_INSTITUTION_EMAIL }, include: { workspace: true } });
    if (!bankInstitution?.workspace) throw new Error('Banco central de questões não encontrado.');
    for (const name of subjectNames) {
      const rows = await prisma.question.findMany({
        where: { subject: name, topicId: { not: null }, workspaceId: bankInstitution.workspace.id },
        take: 300,
        select: { id: true, difficulty: true, alternatives: { select: { position: true, isCorrect: true } } },
      });
      pool.set(name, rows
        .filter((q) => q.alternatives.length >= 2 && q.alternatives.length <= 5 && q.alternatives.filter((a) => a.isCorrect).length === 1 && [...q.alternatives].map((a) => a.position).sort((a, b) => a - b).every((p, i) => p === i + 1))
        .map((q) => ({ id: q.id, correct: q.alternatives.find((a) => a.isCorrect)!.position, count: q.alternatives.length, difficulty: q.difficulty })));
    }
    const used = new Set<string>();
    const random = rng(2026);
    const pick = (subject: string, n: number) => {
      const list = (pool.get(subject) ?? []).filter((q) => !used.has(q.id));
      const out = [];
      while (out.length < n && list.length) out.push(list.splice(Math.floor(random() * list.length), 1)[0]);
      out.forEach((q) => used.add(q.id));
      return out;
    };
    const plans = SIMULATIONS.map((s) => ({ ...s, questions: Object.entries(s.mix).flatMap(([subject, n]) => pick(subject, n).map((q) => ({ ...q, subject }))) }));

    // ---------------------------------------------------------- simulados e entregas
    const teacherToken = await login(DEMO_STAFF.teacher.email);
    const now = Date.now();
    let submissions = 0;
    for (const klass of classes) {
      const existing = await prisma.simulation.findMany({ where: { classId: klass.id }, select: { id: true, title: true } });
      for (const plan of plans) {
        let sim = existing.find((s) => s.title === plan.title);
        if (!sim) {
          const res = await api<{ id: string }>('/simulations', teacherToken, {
            method: 'POST',
            body: JSON.stringify({ title: plan.title, questionIds: plan.questions.map((q) => q.id), classId: klass.id, assessmentType: 'SIMULATION' }),
          });
          if (res.status !== 201) throw new Error(`Não criou "${plan.title}": ${res.status} ${JSON.stringify(res.body)}`);
          sim = { id: res.body.id, title: plan.title };
          const created = new Date(now - (plan.daysAgo + 2) * DAY);
          await prisma.simulation.update({ where: { id: sim.id }, data: { createdAt: created } });
        }
        const items = await prisma.simulationItem.findMany({ where: { simulationId: sim.id }, orderBy: { position: 'asc' }, select: { position: true, correctPosition: true, alternatives: true, subject: true } });
        const isLast = plan.daysAgo === Math.min(...plans.map((p) => p.daysAgo));

        for (const [index, student] of klass.students.entries()) {
          // Inativos: nada nos últimos 10 dias.
          if (student.role === 'inactive' && plan.daysAgo < 12) continue;
          const already = await prisma.simulationSubmission.findUnique({ where: { simulationId_userId: { simulationId: sim.id, userId: student.id } } });
          if (already) continue;
          const r = rng(index * 97 + plan.daysAgo * 13 + (klass.offset < 0 ? 5 : 1));
          // Evolução: as provas antigas saem um pouco piores; a turma B é mais fraca.
          const trend = plan.daysAgo > 40 ? -0.12 : plan.daysAgo > 20 ? -0.04 : 0.02;
          const answers = items.map((item, i) => {
            const alternatives = item.alternatives as Array<{ position: number }>;
            let p = student.ability + klass.offset + trend + (item.subject === 'Matemática' ? 0.04 : item.subject === 'Física' ? -0.08 : 0);
            // Sequência de erros: erra as últimas questões da prova mais recente.
            if (student.role === 'streak' && isLast && i >= items.length - 5) p = 0;
            const right = r() < Math.max(0.05, Math.min(0.97, p));
            const wrong = alternatives.map((a) => a.position).filter((pos) => pos !== item.correctPosition);
            return { position: item.position, selectedPosition: right ? item.correctPosition : wrong[Math.floor(r() * wrong.length)] };
          });
          const token = await login(student.email);
          const res = await api(`/simulations/${sim.id}/submission`, token, { method: 'POST', body: JSON.stringify({ answers }) });
          if (res.status !== 201 && res.status !== 200) throw new Error(`Entrega falhou (${student.email}, ${plan.title}): ${res.status}`);
          const submittedAt = new Date(now - plan.daysAgo * DAY + Math.floor(r() * 8) * 3600_000);
          await prisma.simulationSubmission.update({
            where: { simulationId_userId: { simulationId: sim.id, userId: student.id } },
            data: { submittedAt, startedAt: new Date(submittedAt.getTime() - (35 + Math.floor(r() * 40)) * 60_000) },
          });
          submissions++;
        }
      }

      // A turma existe desde o início do semestre: os painéis só contam o que
      // aconteceu depois da entrada do aluno na turma.
      await prisma.classMember.updateMany({ where: { classId: klass.id }, data: { joinedAt: new Date(now - 60 * DAY) } });

      // Tempo de estudo dos últimos 30 dias (inativos param há mais de 7 dias).
      for (const [index, student] of klass.students.entries()) {
        const has = await prisma.studyTimeLog.count({ where: { userId: student.id } });
        if (has) continue;
        const r = rng(index * 31 + 7);
        const logs: Prisma.StudyTimeLogCreateManyInput[] = [];
        for (let d = 30; d >= 0; d--) {
          if (student.role === 'inactive' && d < 9) continue;
          if (r() > 0.35 + student.ability * 0.5) continue;
          const minutes = 20 + Math.floor(r() * 70);
          const end = new Date(now - d * DAY - Math.floor(r() * 6) * 3600_000);
          logs.push({ userId: student.id, subjectId: studySubjects[Math.floor(r() * studySubjects.length)]?.id ?? null, startTime: new Date(end.getTime() - minutes * 60_000), endTime: end, durationMinutes: minutes });
        }
        if (logs.length) await prisma.studyTimeLog.createMany({ data: logs });
      }
    }

    console.log(`Instituição: ${INSTITUTION.name}`);
    console.log(`Turmas: ${classes.map((c) => `${c.name} (${c.students.length} alunos)`).join(', ')} · entregas novas: ${submissions}`);
    console.log(`Direção:      ${DEMO_STAFF.director.email}`);
    console.log(`Coordenação:  ${DEMO_STAFF.coordinator.email}`);
    console.log(`Professora:   ${DEMO_STAFF.teacher.email}`);
    console.log(`Aluna (cena 1): ${classes[0].students[0].email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
