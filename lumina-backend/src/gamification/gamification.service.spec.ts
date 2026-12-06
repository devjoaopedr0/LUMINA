import { describe, expect, it, vi } from 'vitest';
import { AccountType } from '@prisma/client';
import { GamificationService } from './gamification.module';
import type { PrismaService } from '../database/prisma.service';
import type { UserWithProfile } from '../users/users.repository';

const now = new Date('2026-12-05T15:00:00Z');
const student = { id: 'u1', accountType: AccountType.STUDENT_INSTITUTION } as UserWithProfile;

function prisma() {
  return {
    questionAttempt: {
      count: vi.fn(({ where }) => Promise.resolve(where.isCorrect ? 3 : 6)),
      findMany: vi.fn().mockResolvedValue([0, 1, 2, 3, 4, 5].map(() => ({ createdAt: new Date('2026-12-04T15:00:00Z') }))),
    },
    simulationSubmission: { findMany: vi.fn().mockResolvedValue([{ total: 10, correct: 7, submittedAt: new Date('2026-12-03T15:00:00Z') }]) },
    studyTimeLog: { findMany: vi.fn().mockResolvedValue([{ endTime: new Date('2026-12-05T13:00:00Z'), durationMinutes: 30 }]) },
    essayCorrectionUsage: { findMany: vi.fn().mockResolvedValue([{ id: 'a', essayId: 'e1', createdAt: new Date('2026-12-02T15:00:00Z') }, { id: 'b', essayId: 'e1', createdAt: new Date('2026-12-02T16:00:00Z') }]) },
    flashcardReview: { count: vi.fn().mockResolvedValue(4) },
    topicMastery: { count: vi.fn().mockResolvedValue(2) },
    essayCorrection: { aggregate: vi.fn().mockResolvedValue({ _max: { totalScore: 720 } }) },
    topicMasteryHistory: { findMany: vi.fn().mockResolvedValue([{ topicId: 't1' }]) },
  };
}

describe('GamificationService', () => {
  it('só alunos', async () => {
    const service = new GamificationService(prisma() as unknown as PrismaService);
    await expect(service.me({ id: 't', accountType: AccountType.TEACHER } as UserWithProfile, now)).rejects.toThrow('alunos');
  });

  it('junta banco, simulados, estudo, redações e flashcards', async () => {
    const service = new GamificationService(prisma() as unknown as PrismaService);
    const view = await service.me(student, now);
    // 16 questões (6 banco + 10 simulado), 10 acertos; 30 min = 3 + dia 20; 1 simulado; 1 redação; 4 flashcards
    expect(view.xp).toMatchObject({ questions: 42, study: 23, simulations: 30, essays: 50, flashcards: 4, total: 149 });
    expect(view.level.level).toBe(2);
    // Dias ativos: 03/12 (simulado, 10 questões), 04/12 (6 questões), 05/12 (30 min).
    expect(view.streak).toEqual({ current: 3, longest: 3, activeToday: true });
    expect(view.week.missions.find((m) => m.code === 'SIMULATION_1')?.done).toBe(true);
    expect(view.week.missions.find((m) => m.code === 'ESSAY_1')?.progress).toBe(1);
    expect(view.achievements.find((a) => a.code === 'ESSAY_700')?.earned).toBe(true);
    expect(view.achievements.find((a) => a.code === 'RECOVERED_1')?.earned).toBe(true);
  });
});
