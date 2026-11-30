import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../database/prisma.service';
import { QuestionAccessService } from '../questions/question-access.service';
import { AdaptiveSimulationService } from './adaptive-simulation.service';
import { SimulationsController } from './simulations.module';

const question = (id: string, workspaceId: string) => ({
  id, workspaceId, difficulty: 'MEDIA', stem: id, subject: 'Matemática', topic: `t-${id}`,
  alternatives: [{ position: 1, text: 'a', isCorrect: false }, { position: 2, text: 'b', isCorrect: true }],
});

describe('AdaptiveSimulationService', () => {
  let session: any;
  let prisma: any;
  let service: AdaptiveSimulationService;

  beforeEach(() => {
    session = { id: 's1', userId: 'ana', examId: null, status: 'IN_PROGRESS', estimatedAbility: 0.5, skills: {}, steps: [] };
    const all = [question('banco-1', 'bank'), question('banco-2', 'bank'), question('propria', 'personal-ana'), question('prova-do-professor', 'escola')];
    const allowed = (q: any, w: any) => w.workspaceId.in.includes(q.workspaceId) && !w.id.notIn.includes(q.id);
    prisma = {
      adaptiveSimulationSession: {
        findFirst: vi.fn(async ({ where }: any) => (where.id === session.id && where.userId === session.userId ? session : null)),
        update: vi.fn(async ({ data }: any) => Object.assign(session, data)),
      },
      adaptiveSimulationStep: { create: vi.fn(async ({ data }: any) => { session.steps.push(data); return data; }) },
      question: {
        findMany: vi.fn(async ({ where }: any) => all.filter((q) => allowed(q, where))),
        findUnique: vi.fn(async ({ where }: any) => all.find((q) => q.id === where.id) ?? null),
        findFirst: vi.fn(async ({ where }: any) => all.find((q) => q.id === where.AND[0].id && allowed(q, where.AND[1])) ?? null),
      },
    };
    const access = {
      getPersonalWorkspace: async (id: string) => ({ id: `personal-${id}` }),
      getBankWorkspace: async () => ({ id: 'bank' }),
    } as unknown as QuestionAccessService;
    service = new AdaptiveSimulationService(prisma as PrismaService, access);
  });

  it('a sessão de outro aluno responde como inexistente em todas as ações', async () => {
    const actions = [
      () => service.nextQuestion('beto', 's1'),
      () => service.answer('beto', 's1', 'banco-1', 2),
      () => service.finish('beto', 's1'),
      () => service.abandon('beto', 's1'),
      () => service.summary('beto', 's1'),
    ];
    for (const action of actions) await expect(action()).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.adaptiveSimulationSession.update).not.toHaveBeenCalled();
    expect(prisma.adaptiveSimulationStep.create).not.toHaveBeenCalled();
  });

  it('usa o banco central e as questões do aluno, sem repetir nem usar as da escola', async () => {
    const seen: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      const next = session.status === 'IN_PROGRESS' ? await service.nextQuestion('ana', 's1') : null;
      if (!next) break;
      seen.push(next.questionId);
      expect(next.alternatives[0]).not.toHaveProperty('isCorrect');
      await service.answer('ana', 's1', next.questionId, 2);
    }
    expect(seen.sort()).toEqual(['banco-1', 'banco-2', 'propria']);
  });

  it('não revela o gabarito de questão fora da lista nem já respondida', async () => {
    await expect(service.answer('ana', 's1', 'prova-do-professor', 1)).rejects.toBeInstanceOf(NotFoundException);
    await service.answer('ana', 's1', 'banco-1', 1);
    await expect(service.answer('ana', 's1', 'banco-1', 2)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('abandonar não altera uma sessão já concluída', async () => {
    session.status = 'COMPLETED';
    await service.abandon('ana', 's1');
    expect(session.status).toBe('COMPLETED');
  });

  it('a rota fixa "adaptive" é registrada antes de ":id"', () => {
    const proto = SimulationsController.prototype as any;
    const getPaths = Object.getOwnPropertyNames(proto)
      .filter((name) => name !== 'constructor' && Reflect.getMetadata('method', proto[name]) === 0)
      .map((name) => Reflect.getMetadata('path', proto[name]));
    expect(getPaths).toContain('adaptive');
    expect(getPaths.indexOf('adaptive')).toBeLessThan(getPaths.indexOf(':id'));
  });
});
