import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import type { TeacherAnalyticsService } from '../institutional-analytics/teacher-analytics.service';
import { ComparisonService } from './comparison.service';
import type { ReportsService } from './reports.service';

const now = new Date('2026-12-07T15:00:00Z');
const day = (n: number) => new Date(now.getTime() - n * 24 * 3600_000);

function setup(allowed: boolean) {
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue({ email: 'a@x', profile: { firstName: 'Ana', lastName: null } }) },
    questionAttempt: {
      findMany: vi.fn().mockResolvedValue([
        ...Array.from({ length: 10 }, (_, i) => ({ isCorrect: i < 8, createdAt: day(3), question: { subject: 'Matemática', topic: 'Funções', topicId: 't1' } })),
        ...Array.from({ length: 10 }, (_, i) => ({ isCorrect: i < 5, createdAt: day(40), question: { subject: 'Matemática', topic: 'Funções', topicId: 't1' } })),
      ]),
    },
    simulationSubmission: { findMany: vi.fn().mockResolvedValue([]) },
    studyTimeLog: { aggregate: vi.fn().mockResolvedValue({ _sum: { durationMinutes: 60 } }) },
    essay: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const reports = { assertCanSeeStudent: vi.fn(allowed ? async () => undefined : async () => { throw new NotFoundException(); }) };
  const analytics = { analyticsForClasses: vi.fn() };
  const service = new ComparisonService(prisma as unknown as PrismaService, reports as unknown as ReportsService, analytics as unknown as TeacherAnalyticsService);
  return { prisma, reports, analytics, service };
}

describe('evolução individual', () => {
  it('confere o acesso antes de ler qualquer dado do aluno', async () => {
    const { prisma, service } = setup(false);
    await expect(service.studentEvolution('prof', 'aluno-de-fora', 30, now)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.questionAttempt.findMany).not.toHaveBeenCalled();
  });

  it('compara só com o próprio histórico e nunca lê dados da turma', async () => {
    const { prisma, analytics, service } = setup(true);
    const r = await service.studentEvolution('aluno', 'aluno', 30, now);
    expect(analytics.analyticsForClasses).not.toHaveBeenCalled();
    expect(prisma.questionAttempt.findMany.mock.calls[0][0].where.userId).toBe('aluno');
    expect(r).not.toHaveProperty('classes');
    expect(r.self.questionAccuracy).toMatchObject({ current: 80, previous: 50, trend: 'up' });
    expect(r.overall).toBe('up');
    expect(r.topics[0]).toMatchObject({ label: 'Funções', subject: 'Matemática', change: 30 });
    expect(r.weekly).toHaveLength(12);
    expect(r.competencies).toEqual([]);
  });
});
