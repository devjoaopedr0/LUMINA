import { ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { PlanLimitExceededException } from '../plans/plan-usage.service';
import { AnswerKeysService } from './answer-keys.service';

const student = { id: 'aluno', accountType: 'STUDENT_INDEPENDENT' };
const teacher = { id: 'prof', accountType: 'TEACHER' };

function explainSetup(options: { ai?: unknown; planUsage?: unknown } = {}) {
  const prisma = {
    answerKeyItem: {
      findMany: vi.fn().mockResolvedValue([{
        number: 91, language: '', answer: 2, area: null,
        question: { id: 'q91', workspaceId: 'banco', stem: 'Enunciado', subject: 'Biologia', imageUrl: null, alternatives: [{ position: 1, text: 'Errada' }, { position: 2, text: 'Certa' }] },
      }]),
    },
  };
  const ai = options.ai ?? { generateStructured: vi.fn().mockResolvedValue({ text: 'A resposta é B porque o texto diz.', model: 'modelo-x' }) };
  const planUsage = options.planUsage ?? { consume: vi.fn().mockResolvedValue({ period: '2026-12-06' }), refund: vi.fn().mockResolvedValue(undefined) };
  const service = new AnswerKeysService(prisma as never, undefined, ai as never, undefined, planUsage as never);
  vi.spyOn(service as unknown as { loadVisible: () => Promise<unknown> }, 'loadVisible').mockResolvedValue({ id: 'k' } as never);
  return { service, ai: ai as { generateStructured: ReturnType<typeof vi.fn> }, planUsage: planUsage as { consume: ReturnType<typeof vi.fn>; refund: ReturnType<typeof vi.fn> } };
}

describe('explicação do gabarito: custo de IA', () => {
  it('conta uma mensagem da LuminIA e não chama a IA de novo para a mesma pergunta', async () => {
    const { service, ai, planUsage } = explainSetup();
    const first = await service.explainQuestion(student, 'k', 91, 1, null);
    const second = await service.explainQuestion(student, 'k', 91, 1, null);
    expect(first).toMatchObject({ source: 'ai', limitReached: false });
    expect(second).toMatchObject({ source: 'ai', explanation: first.explanation });
    expect(ai.generateStructured).toHaveBeenCalledTimes(1);
    expect(planUsage.consume).toHaveBeenCalledTimes(1);
    expect(planUsage.consume).toHaveBeenCalledWith('aluno', 'LUMINIA_MESSAGE');
  });

  it('outra resposta marcada é outra explicação', async () => {
    const { service, ai } = explainSetup();
    await service.explainQuestion(student, 'k', 91, 1, null);
    await service.explainQuestion(student, 'k', 91, 3, null);
    expect(ai.generateStructured).toHaveBeenCalledTimes(2);
  });

  it('sem cota, devolve o roteiro por regras sem chamar a IA', async () => {
    const planUsage = {
      consume: vi.fn().mockRejectedValue(new PlanLimitExceededException('FREE' as never, { feature: 'LUMINIA_MESSAGE', used: 10, limit: 10 } as never)),
      refund: vi.fn(),
    };
    const { service, ai } = explainSetup({ planUsage });
    const result = await service.explainQuestion(student, 'k', 91, 1, null);
    expect(result).toMatchObject({ source: 'rules', model: null, limitReached: true });
    expect(ai.generateStructured).not.toHaveBeenCalled();
  });

  it('se a IA falhar, devolve a mensagem para a cota', async () => {
    const ai = { generateStructured: vi.fn().mockRejectedValue(new Error('fora do ar')) };
    const { service, planUsage } = explainSetup({ ai });
    const result = await service.explainQuestion(student, 'k', 91, 1, null);
    expect(result).toMatchObject({ source: 'rules', limitReached: false });
    expect(planUsage.refund).toHaveBeenCalledWith('aluno', 'LUMINIA_MESSAGE', '2026-12-06');
  });

  it('erro inesperado ao conferir a cota não é engolido', async () => {
    const planUsage = { consume: vi.fn().mockRejectedValue(new Error('banco fora')), refund: vi.fn() };
    const { service } = explainSetup({ planUsage });
    await expect(service.explainQuestion(student, 'k', 91, 1, null)).rejects.toThrow('banco fora');
  });
});

function suggestSetup(options: { pending?: boolean; allowed?: boolean } = {}) {
  const prisma = {
    exam: { findUnique: vi.fn().mockResolvedValue({ id: 'exam-1', name: 'Simulado', year: 2026 }) },
    answerKey: {
      // 1ª busca: gabarito oficial; 2ª: rascunho sugerido pelo mesmo professor.
      findFirst: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(options.pending ? { id: 'rascunho' } : null),
      create: vi.fn().mockResolvedValue({ id: 'key-1' }),
    },
    workspace: { findFirst: vi.fn().mockResolvedValue({ id: 'bank' }) },
    workspaceMember: {
      findMany: vi.fn().mockResolvedValue([{ workspaceId: 'w1' }]),
      findFirst: vi.fn().mockResolvedValue({ workspaceId: 'w1' }),
    },
    question: {
      findMany: vi.fn().mockResolvedValue([{
        id: 'q1', workspaceId: 'w1', examNumber: 1, sourceId: null, stem: 'Questão.', subject: 'Biologia', imageUrl: null,
        alternatives: [{ position: 1, text: 'A', isCorrect: false }, { position: 2, text: 'B', isCorrect: false }],
      }]),
    },
  };
  const ai = { generateStructured: vi.fn().mockResolvedValue({ text: '{"answer":"B","justification":"Porque sim."}', model: 'modelo-teste' }) };
  const limits = { allow: vi.fn().mockResolvedValue(options.allowed ?? true) };
  const service = new AnswerKeysService(prisma as never, undefined, ai as never, undefined, undefined, limits as never);
  vi.spyOn(service, 'get').mockResolvedValue({ id: 'key-1' } as never);
  return { service, prisma, ai, limits };
}

describe('gabarito sugerido por IA: custo', () => {
  it('recusa gerar outro enquanto houver um rascunho da mesma prova', async () => {
    const { service, ai, limits } = suggestSetup({ pending: true });
    const error = await service.suggestWithAi(teacher, { examId: 'exam-1', numbers: [1] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({ answerKeyId: 'rascunho' });
    expect(ai.generateStructured).not.toHaveBeenCalled();
    expect(limits.allow).not.toHaveBeenCalled();
  });

  it('o rascunho procurado é do mesmo professor, da mesma prova e aplicação', async () => {
    const { service, prisma } = suggestSetup();
    await service.suggestWithAi(teacher, { examId: 'exam-1', numbers: [1] });
    expect(prisma.answerKey.findFirst.mock.calls[1][0].where).toMatchObject({
      examId: 'exam-1', origin: 'AI_SUGGESTED', status: 'DRAFT', createdBy: 'prof', application: 'Regular', day: null, bookletColor: null,
    });
  });

  it('respeita o limite diário por professor antes de chamar a IA', async () => {
    const { service, ai, limits } = suggestSetup({ allowed: false });
    const error = await service.suggestWithAi(teacher, { examId: 'exam-1', numbers: [1] }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    expect(limits.allow).toHaveBeenCalledWith('answer-key-ai', 'prof', AnswerKeysService.AI_SUGGESTIONS_PER_DAY, 24 * 60 * 60 * 1000);
    expect(ai.generateStructured).not.toHaveBeenCalled();
  });

  it('dentro do limite, gera normalmente', async () => {
    const { service, ai } = suggestSetup();
    const result = await service.suggestWithAi(teacher, { examId: 'exam-1', numbers: [1] });
    expect(ai.generateStructured).toHaveBeenCalledTimes(1);
    expect(result.counts.ai).toBe(1);
  });
});
