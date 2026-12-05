import { describe, expect, it, vi } from 'vitest';
import { AccountType } from '@prisma/client';
import { GoalsService } from './goals.module';
import type { PrismaService } from '../database/prisma.service';
import type { UserWithProfile } from '../users/users.repository';

const now = new Date('2026-12-04T18:00:00Z');
const student = { id: 'u1', accountType: AccountType.STUDENT_INDEPENDENT } as UserWithProfile;
const teacher = { id: 't1', accountType: AccountType.TEACHER } as UserWithProfile;
const row = (over: object = {}) => ({ id: 'g1', userId: 'u1', metric: 'QUESTIONS', target: 50, period: 'WEEKLY', startDate: null, endDate: null, createdAt: now, archivedAt: null, ...over });

function setup(active = 0) {
  const prisma = {
    personalGoal: {
      findMany: vi.fn().mockResolvedValue([row()]),
      count: vi.fn().mockResolvedValue(active),
      create: vi.fn(({ data }) => Promise.resolve(row(data))),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    questionAttempt: { count: vi.fn().mockResolvedValue(30) },
    simulationSubmission: { aggregate: vi.fn().mockResolvedValue({ _sum: { total: 25 } }) },
    studyTimeLog: { findMany: vi.fn().mockResolvedValue([]) },
    essayCorrectionUsage: { findMany: vi.fn().mockResolvedValue([{ id: 'a', essayId: 'e1' }, { id: 'b', essayId: 'e1' }, { id: 'c', essayId: null }]) },
  };
  return { prisma, service: new GoalsService(prisma as unknown as PrismaService) };
}

describe('GoalsService', () => {
  it('só alunos têm metas pessoais', async () => {
    const { service } = setup();
    await expect(service.list(teacher, now)).rejects.toThrow('alunos');
  });

  it('questões somam o banco e os simulados da semana', async () => {
    const { service, prisma } = setup();
    const [goal] = await service.list(student, now);
    expect(goal).toMatchObject({ progress: 55, done: true, start: '2026-11-30', end: '2026-12-06', daysLeft: 2, finished: false });
    expect(prisma.questionAttempt.count.mock.calls[0][0].where.createdAt.gte.toISOString()).toBe('2026-11-30T03:00:00.000Z');
  });

  it('redação corrigida de novo conta uma vez só', async () => {
    const { service, prisma } = setup();
    prisma.personalGoal.findMany.mockResolvedValue([row({ metric: 'ESSAYS', target: 3 })]);
    const [goal] = await service.list(student, now);
    expect(goal).toMatchObject({ progress: 2, done: false });
  });

  it('recusa a sexta meta ativa e metas inválidas', async () => {
    await expect(setup(5).service.create(student, { metric: 'QUESTIONS', target: 10, period: 'WEEKLY' }, now)).rejects.toThrow('até 5 metas');
    await expect(setup().service.create(student, { metric: 'STUDY_DAYS', target: 9, period: 'WEEKLY' }, now)).rejects.toThrow('vai até 7');
  });

  it('meta semanal ignora datas enviadas', async () => {
    const { service, prisma } = setup();
    await service.create(student, { metric: 'QUESTIONS', target: 10, period: 'WEEKLY', startDate: '2026-12-01', endDate: '2026-12-02' }, now);
    expect(prisma.personalGoal.create.mock.calls[0][0].data).toMatchObject({ startDate: null, endDate: null });
  });

  it('só encerra meta do próprio aluno', async () => {
    const { service, prisma } = setup();
    prisma.personalGoal.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.archive(student, 'g9')).rejects.toThrow('não encontrada');
    expect(prisma.personalGoal.updateMany.mock.calls[0][0].where).toMatchObject({ id: 'g9', userId: 'u1', archivedAt: null });
  });
});
