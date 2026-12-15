import { ForbiddenException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { activeInWeek, buildBetaMetrics, cleanEventProps, excludedDomains, FUNNEL_STEPS, type FunnelStep, isExcludedEmail, weekStartOf } from './beta-metrics';
import { BetaController, FeedbackService, ProductEventsService } from './beta.module';

const DAY = 24 * 3600_000;
const now = new Date('2026-12-14T15:00:00Z');
const daysAgo = (n: number, hours = 0) => new Date(now.getTime() - n * DAY + hours * 3600_000);
const emptyFirsts = () => Object.fromEntries(FUNNEL_STEPS.map((s) => [s, new Map<string, Date>()])) as Record<FunnelStep, Map<string, Date>>;

describe('detalhe dos eventos', () => {
  it('aceita só o passo e o caminho da tela, sem parâmetros nem ids', () => {
    expect(cleanEventProps({ step: 'objetivo', page: '/app/questoes/0f8fad5b-d9cb-469f-a165-70867728950e?q=x#y', email: 'a@b.c' })).toEqual({ step: 'objetivo', page: '/app/questoes/:id' });
    expect(cleanEventProps({ step: 'Texto livre com espaço', page: 'https://fora.com' })).toBeNull();
    expect(cleanEventProps('qualquer coisa')).toBeNull();
  });

  it('contas de teste ficam fora das métricas', () => {
    const domains = excludedDomains(undefined);
    expect(isExcludedEmail('aluno@lumina.dev', domains)).toBe(true);
    expect(isExcludedEmail('marina@demo.lumina.dev', domains)).toBe(true);
    expect(isExcludedEmail('aluna@gmail.com', domains)).toBe(false);
    expect(excludedDomains(' @teste.com.br, , invalido ')).toEqual(['teste.com.br']);
  });
});

describe('métricas do beta', () => {
  it('ativação conta só a ação principal nos 7 primeiros dias; funil com mediana', () => {
    const students = [
      { id: 'a', createdAt: daysAgo(20) },
      { id: 'b', createdAt: daysAgo(20) },
      { id: 'c', createdAt: daysAgo(3) },
      { id: 'd', createdAt: daysAgo(3) },
    ];
    const firsts = emptyFirsts();
    firsts.question.set('a', daysAgo(20, 2)); // 2 h depois: ativou
    firsts.question.set('b', daysAgo(5)); // 15 dias depois: não conta para a ativação
    firsts.essay.set('c', daysAgo(3, 4)); // 4 h depois: ativou
    firsts.schedule.set('d', daysAgo(3, 1)); // cronograma sozinho não ativa
    const m = buildBetaMetrics({ now, days: 30, students, firsts, activity: new Map(), events: [{ name: 'onboarding_completed', users: 2 }], active: { last7: 3, last30: 4 } });
    expect(m.signups).toBe(4);
    expect(m.activation).toEqual({ activated: 2, rate: 0.5, withinDays: 7 });
    const question = m.funnel.find((f) => f.step === 'question')!;
    expect(question).toMatchObject({ users: 2, rate: 0.5 });
    expect(question.medianHoursToFirst).toBeCloseTo((2 + 15 * 24) / 2, 1);
    expect(m.events.find((e) => e.name === 'onboarding_completed')?.users).toBe(2);
    expect(m.events.find((e) => e.name === 'onboarding_started')?.users).toBe(0);
  });

  it('retenção por semana; semana que não terminou fica vazia', () => {
    const a = { id: 'a', createdAt: daysAgo(40) };
    const b = { id: 'b', createdAt: daysAgo(40) };
    const c = { id: 'c', createdAt: daysAgo(10) };
    const activity = new Map([
      ['a', [daysAgo(32), daysAgo(11)]], // dia 8 (semana 1) e dia 29 (semana 4)
      ['b', [daysAgo(39)]], // só o dia 1
      ['c', [daysAgo(2)]], // dia 8: semana 1 terminou? 10 - 7 = 3 dias, ainda não
    ]);
    expect(activeInWeek(c, activity.get('c'), 1, now)).toBeNull();
    const m = buildBetaMetrics({ now, days: 60, students: [a, b, c], firsts: emptyFirsts(), activity, events: [], active: { last7: 0, last30: 0 } });
    expect(m.retention.overall).toEqual({ w1: 0.5, w2: 0, w4: 0.5 });
    expect(m.retention.cohorts.map((g) => g.size).reduce((x, y) => x + y, 0)).toBe(3);
  });

  it('sem cadastros, taxas vazias (não zero)', () => {
    const m = buildBetaMetrics({ now, days: 30, students: [], firsts: emptyFirsts(), activity: new Map(), events: [], active: { last7: 0, last30: 0 } });
    expect(m.activation.rate).toBeNull();
    expect(m.retention.overall).toEqual({ w1: null, w2: null, w4: null });
  });

  it('semana começa na segunda, no horário de Brasília', () => {
    // Domingo 13/12 às 23h em Brasília = segunda 14/12 02h UTC: ainda é a semana de 07/12.
    expect(weekStartOf(new Date('2026-12-14T02:00:00Z'))).toBe('2026-12-07');
    expect(weekStartOf(new Date('2026-12-14T15:00:00Z'))).toBe('2026-12-14');
  });
});

describe('eventos, feedback e acesso', () => {
  const allow = (ok = true) => ({ allow: vi.fn().mockResolvedValue(ok) }) as never;

  it('evento grava só o detalhe limpo e nunca derruba a tela', async () => {
    const create = vi.fn().mockRejectedValue(new Error('banco fora'));
    const service = new ProductEventsService({ productEvent: { create } } as never, allow());
    await expect(service.track('u1', 'next_step_clicked', { page: '/app?x=1', step: 'questoes' })).resolves.toBeUndefined();
    expect(create.mock.calls[0][0].data).toEqual({ userId: 'u1', name: 'next_step_clicked', props: { page: '/app', step: 'questoes' } });

    const blocked = vi.fn();
    await new ProductEventsService({ productEvent: { create: blocked } } as never, allow(false)).track('u1', 'feedback_opened');
    expect(blocked).not.toHaveBeenCalled();
  });

  const config = (to?: string) => ({ get: vi.fn(() => to) }) as never;
  const student = { id: 'u1', email: 'aluna@gmail.com', accountType: 'STUDENT_INDEPENDENT', profile: { firstName: 'Ana', lastName: 'Souza' } } as never;

  it('feedback vai por e-mail com a tela sem parâmetros e resposta para quem mandou', async () => {
    const sendFeedbackEmail = vi.fn().mockResolvedValue(undefined);
    const service = new FeedbackService({ sendFeedbackEmail } as never, config('equipe@lumina.com.br'), allow());
    await expect(service.send(student, { kind: 'BUG', message: 'O botão não abre', page: '/app/simulados?id=9' })).resolves.toEqual({ sent: true });
    expect(sendFeedbackEmail).toHaveBeenCalledWith('equipe@lumina.com.br', {
      kind: 'Algo deu errado',
      message: 'O botão não abre',
      page: '/app/simulados',
      author: { name: 'Ana Souza', email: 'aluna@gmail.com', accountType: 'STUDENT_INDEPENDENT' },
    });
  });

  it('feedback sem caixa configurada, acima do limite ou com falha no envio avisa a pessoa', async () => {
    const sendFeedbackEmail = vi.fn().mockRejectedValue(new Error('provedor fora'));
    await expect(new FeedbackService({ sendFeedbackEmail } as never, config(''), allow()).send(student, { kind: 'IDEA', message: 'abc' })).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(new FeedbackService({ sendFeedbackEmail } as never, config('x@y.com'), allow(false)).send(student, { kind: 'IDEA', message: 'abc' })).rejects.toBeInstanceOf(HttpException);
    await expect(new FeedbackService({ sendFeedbackEmail } as never, config('x@y.com'), allow()).send(student, { kind: 'IDEA', message: 'abc' })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('métricas só para ADMIN', () => {
    const controller = new BetaController({} as never, {} as never, { metrics: vi.fn() } as never);
    expect(() => controller.betaMetrics(student)).toThrow(ForbiddenException);
    expect(() => controller.betaMetrics({ id: 'adm', accountType: 'ADMIN' } as never)).not.toThrow();
  });
});
