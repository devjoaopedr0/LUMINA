import { ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailCampaignsService } from './email-campaigns.service';
import { EMAIL_CATALOG, EMAIL_RULES, EmailKind } from './email-catalog';
import { EmailContentService } from './email-content.service';
import { EmailLifecycleService } from './email-lifecycle.service';
import { EmailOutboxService } from './email-outbox.service';
import { EmailPreferencesService } from './email-preferences.service';
import { EmailProviderError } from './email-provider';
import { createUnsubscribeToken } from './unsubscribe-token';

const NOON = new Date('2026-12-01T15:00:00Z'); // terça, 12h em Brasília
const MIN = 60_000;
const USER = '7d9f6c1e-0f7b-4a52-9f0e-0c8f3f8b7a11';
const CONTENT = { subject: 'S', preheader: 'P', title: 'T', paragraphs: [] };

describe('fila de e-mails', () => {
  let rows: any[];
  let user: any;
  let prisma: any;
  let emails: any;
  let content: any;
  let outbox: EmailOutboxService;

  const matches = (row: any, where: any): boolean => Object.entries(where).every(([key, cond]: [string, any]) => {
    const value = row[key];
    if (cond === null || typeof cond !== 'object' || cond instanceof Date) return value === cond;
    if ('not' in cond) return value !== cond.not;
    if (value === null || value === undefined) return false;
    return (!('lte' in cond) || value <= cond.lte) && (!('lt' in cond) || value < cond.lt) && (!('gt' in cond) || value > cond.gt);
  });
  const add = (kind: EmailKind, extra: object = {}) => {
    const row = {
      id: `m${rows.length + 1}`, userId: USER, kind, category: EMAIL_CATALOG[kind].category, refs: { x: '1' }, status: 'PENDING', attempts: 0,
      nextAttemptAt: new Date(NOON.getTime() - 1000), firstAttemptAt: null, lockedAt: null, reason: null, sentAt: null,
      createdAt: new Date(NOON.getTime() - MIN), ...extra,
    };
    rows.push(row);
    return row as any;
  };

  beforeEach(() => {
    rows = [];
    user = { id: USER, email: 'ana@escola.com.br', emailVerified: true, status: 'ACTIVE', deletedAt: null, lastLogin: null, profile: { firstName: 'Ana' }, emailPreference: null };
    prisma = {
      user: { findUnique: vi.fn(async () => user) },
      emailMessage: {
        findMany: vi.fn(async ({ where, take }: any) => rows.filter((r) => matches(r, where)).slice(0, take).map((r) => ({ ...r }))),
        updateMany: vi.fn(async ({ where, data }: any) => {
          const found = rows.filter((r) => matches(r, where));
          found.forEach((r) => Object.assign(r, data));
          return { count: found.length };
        }),
        update: vi.fn(async ({ where, data }: any) => Object.assign(rows.find((r) => r.id === where.id), data)),
      },
    };
    emails = {
      queueEnabled: true, config: { provider: 'brevo', blockedDomains: ['lumina.dev'], maxRetries: 3 },
      featureEnabled: vi.fn(() => true), deliver: vi.fn(async () => ({ messageId: 'id-1' })),
    };
    content = { build: vi.fn(async () => CONTENT) };
    outbox = new EmailOutboxService(prisma, emails, content);
  });

  it('envia uma vez e limpa as referências', async () => {
    const row = add('welcome');
    await outbox.run(NOON);
    await outbox.run(NOON);
    expect(emails.deliver).toHaveBeenCalledTimes(1);
    expect(emails.deliver).toHaveBeenCalledWith(expect.objectContaining({ idempotencyKey: 'm1', to: user.email, sender: 'notifications' }));
    expect(row).toMatchObject({ status: 'SENT', providerMessageId: 'id-1', refs: {} });
  });

  it('duas instâncias não enviam a mesma mensagem', async () => {
    add('welcome');
    await Promise.all([outbox.run(NOON), new EmailOutboxService(prisma, emails, content).run(NOON)]);
    expect(emails.deliver).toHaveBeenCalledTimes(1);
  });

  it('desligado, não faz nada', async () => {
    add('welcome');
    emails.queueEnabled = false;
    expect(await outbox.run(NOON)).toBe(0);
  });

  it.each([
    ['conta inativa', 'welcome', () => { user.status = 'SUSPENDED'; }, 'inactive_user'],
    ['conta de demonstração', 'welcome', () => { user.email = 'x@demo.lumina.dev'; }, 'invalid_recipient'],
    ['e-mail não confirmado', 'weekly_summary', () => { user.emailVerified = false; }, 'email_not_verified'],
    ['preferência desligada', 'weekly_summary', () => { user.emailPreference = { weeklySummary: false }; }, 'unsubscribed'],
    ['oferta sem autorização', 'promotion', () => undefined, 'unsubscribed'],
    ['automação desligada', 'reengagement', () => { emails.featureEnabled.mockReturnValue(false); }, 'feature_disabled'],
    ['situação que mudou', 'review_reminder', () => { content.build.mockResolvedValue(null); }, 'not_applicable'],
  ])('não envia: %s', async (_name, kind, arrange, reason) => {
    const row = add(kind as EmailKind);
    arrange();
    await outbox.run(NOON);
    expect(row).toMatchObject({ status: 'SKIPPED', reason });
    expect(emails.deliver).not.toHaveBeenCalled();
  });

  it('e-mail essencial sai mesmo com tudo desligado nas preferências', async () => {
    user.emailPreference = { studyUpdates: false, weeklySummary: false, promotions: false };
    user.emailVerified = false;
    expect((await outbox.run(NOON), add('password_changed'), await outbox.run(NOON))).toBe(1);
    expect(rows[0].status).toBe('SENT');
  });

  it('à noite só saem os essenciais; os outros esperam', async () => {
    const summary = add('weekly_summary');
    const security = add('password_changed');
    await outbox.run(new Date('2026-12-02T01:30:00Z')); // 22h30 em Brasília
    expect([summary.status, security.status]).toEqual(['PENDING', 'SENT']);
  });

  it('respeita o intervalo e o teto semanal, sem contar os que respondem a uma ação', async () => {
    const sent = (kind: EmailKind, hours: number) => add(kind, { status: 'SENT', sentAt: new Date(NOON.getTime() - hours * 60 * MIN) });
    sent('study_plan_generated', 1);
    const first = add('review_reminder');
    const second = add('reengagement');
    await outbox.run(NOON);
    expect([first.status, second.reason]).toEqual(['SENT', 'frequency_limit']);

    rows.length = 0;
    [30, 60, 90].forEach((hours) => sent('review_reminder', hours));
    const fourth = add('weekly_summary');
    const plan = add('study_plan_generated');
    await outbox.run(NOON);
    expect([fourth.reason, plan.status]).toEqual(['frequency_limit', 'SENT']);
  });

  it('descarta o que ficou velho demais', async () => {
    const row = add('review_reminder', { createdAt: new Date(NOON.getTime() - 25 * 60 * MIN) });
    await outbox.run(NOON);
    expect(row).toMatchObject({ status: 'SKIPPED', reason: 'too_old' });
  });

  it('tenta de novo com espera crescente e desiste depois do limite', async () => {
    const row = add('welcome');
    emails.deliver.mockRejectedValue(new EmailProviderError('transient', '429'));
    let now = NOON;
    for (const delay of EMAIL_RULES.retryDelaysMinutes) {
      await outbox.run(now);
      expect(row.status).toBe('PENDING');
      expect(row.nextAttemptAt.getTime() - now.getTime()).toBe(delay * MIN);
      now = row.nextAttemptAt;
    }
    await outbox.run(now);
    expect(row).toMatchObject({ status: 'FAILED', attempts: 4 });
    expect(new Set(emails.deliver.mock.calls.map(([c]: any) => c.idempotencyKey)).size).toBe(1);
  });

  it('erro definitivo não tem nova tentativa', async () => {
    const row = add('welcome');
    emails.deliver.mockRejectedValue(new EmailProviderError('permanent', '400:invalid_parameter'));
    await outbox.run(NOON);
    expect(row).toMatchObject({ status: 'FAILED', reason: 'permanent:400:invalid_parameter' });
  });

  it('chave inválida pausa a fila sem gastar tentativas nem perder mensagens', async () => {
    const [a, b] = [add('welcome'), add('password_changed')];
    emails.deliver.mockRejectedValue(new EmailProviderError('configuration', '401'));
    await outbox.run(NOON);
    await outbox.run(new Date(NOON.getTime() + 5 * MIN));
    expect(emails.deliver).toHaveBeenCalledTimes(1);
    expect([a.status, a.attempts, b.status]).toEqual(['PENDING', 0, 'PENDING']);

    emails.deliver.mockResolvedValue({ messageId: 'ok' });
    await outbox.run(new Date(NOON.getTime() + 61 * MIN));
    expect([a.status, b.status]).toEqual(['SENT', 'SENT']);
  });

  it('servidor que caiu no meio: repete só quando é seguro ou essencial', async () => {
    const locked = (minutes: number) => ({ status: 'SENDING', lockedAt: new Date(NOON.getTime() - minutes * MIN), firstAttemptAt: new Date(NOON.getTime() - minutes * MIN) });
    const working = add('study_plan_generated', locked(2));
    const safe = add('study_plan_generated', locked(10));
    const risky = add('study_plan_generated', locked(40));
    const essential = add('payment_confirmed', locked(40));
    await outbox.run(NOON);
    expect([working.status, safe.status, risky.status, essential.status]).toEqual(['SENDING', 'SENT', 'FAILED', 'SENT']);
    expect(risky.reason).toBe('unknown_delivery');
  });

  it('um erro numa mensagem não impede as outras', async () => {
    add('welcome');
    const second = add('password_changed');
    content.build.mockRejectedValueOnce(new Error('falhou'));
    await outbox.run(NOON);
    expect(second.status).toBe('SENT');
  });
});

describe('conteúdo com dados reais', () => {
  const emails = { link: (path: string) => `https://app.teste${path}` } as never;
  const who = { id: USER, firstName: 'Ana', lastLogin: null };
  const build = (prisma: object, tier = 'FREE') => new EmailContentService(prisma as never, emails, { resolve: async () => ({ tier, accessUntil: null }) } as never);

  it('lembrete: usa os assuntos pendentes e some quando não há nada', async () => {
    const db = (topics: number) => ({
      topicMastery: { count: async () => topics, findMany: async () => [{ topic: { name: 'Função afim' }, subject: { name: 'Matemática' } }] },
      flashcard: { count: async () => 0 },
    });
    expect(await build(db(1)).build('review_reminder', who, {}, NOON)).toMatchObject({ preheader: 'Para revisar: 1 assunto.', list: { items: ['Função afim (Matemática)'] } });
    expect(await build(db(0)).build('review_reminder', who, {}, NOON)).toBeNull();
  });

  it('plano de estudos: não avisa se ele já foi apagado', async () => {
    expect(await build({ studySchedule: { findFirst: async () => null } }).build('study_plan_generated', who, {}, NOON)).toBeNull();
  });

  it('retorno: não envia para quem voltou nem para quem nunca estudou', async () => {
    const db = (at: Date | null, seen: Date | null = null) => {
      const max = (field: string, value: Date | null) => ({ aggregate: async () => ({ _max: { [field]: value } }) });
      return {
        studyTimeLog: max('startTime', at), questionAttempt: max('createdAt', null), simulationSubmission: max('submittedAt', null),
        flashcardReview: max('reviewedAt', null), authSession: max('lastUsedAt', seen),
      };
    };
    const old = new Date(NOON.getTime() - 12 * 24 * 60 * MIN);
    expect((await build(db(old)).build('reengagement', who, {}, NOON))?.title).toContain('retomar');
    expect(await build(db(old, NOON)).build('reengagement', who, {}, NOON)).toBeNull();
    expect(await build(db(null)).build('reengagement', who, {}, NOON)).toBeNull();
  });

  describe('assinatura', () => {
    const future = new Date(NOON.getTime() + 5 * 24 * 60 * MIN);
    const past = new Date(NOON.getTime() - 60 * MIN);
    const run = (kind: EmailKind, sub: object | null, tier?: string) => build({
      subscription: { findFirst: async ({ where }: any) => (where.userId === USER && sub ? { id: 's1', source: 'ASAAS', billingCycle: 'MONTHLY', priceCents: 2990, canceledAt: null, ...sub } : null) },
      emailMessage: { count: async () => 0 },
    }, tier).build(kind, who, { subscriptionId: 's1' }, NOON);

    it('pagamento confirmado traz só os dados gravados', async () => {
      const mail = await run('payment_confirmed', { status: 'ACTIVE', currentPeriodEnd: future });
      expect(mail?.facts?.map((f) => f.value.replace(/\s/g, ' '))).toEqual(['Premium mensal', 'R$ 29,90', '06/12/2026']);
    });

    it('não envia quando a situação já mudou', async () => {
      expect(await run('payment_confirmed', { status: 'PAST_DUE', currentPeriodEnd: past })).toBeNull();
      expect(await run('payment_failed', { status: 'ACTIVE', currentPeriodEnd: future })).toBeNull();
      expect(await run('subscription_started', { status: 'ACTIVE', currentPeriodEnd: future })).toBeNull();
      expect(await run('payment_confirmed', null)).toBeNull();
    });

    it('anual no cartão: avisa a renovação, conta o que falta e não diz que está acabando', async () => {
      const yearly = (details: object, over: object = {}) => ({ status: 'ACTIVE', source: 'MERCADO_PAGO', billingType: 'CARD', billingCycle: 'YEARLY', priceCents: 35880, providerSubscriptionId: 'r', currentPeriodEnd: future, note: JSON.stringify(details), ...over });
      expect((await run('annual_renewal_notice', yearly({ paidCount: 12, nextChargeAt: future.toISOString() })))?.paragraphs.join(' ').replace(/\s/g, ' ')).toContain('12 cobranças mensais de R$ 29,90');
      expect(await run('annual_renewal_notice', yearly({ paidCount: 12, endAfter: 12 }))).toBeNull();
      expect((await run('annual_renewal_off', yearly({ paidCount: 4, endAfter: 12 })))?.paragraphs.join(' ')).toContain('faltam 8 cobranças');
      expect((await run('subscription_renewed', yearly({ paidCount: 4 })))?.title).toBe('Cobrança do mês confirmada');
      expect((await run('subscription_renewed', yearly({ paidCount: 13 })))?.title).toBe('Assinatura renovada');
      expect(await run('subscription_expiring', yearly({ paidCount: 4 }))).toBeNull();
    });

    it('aviso de fim: não para a mensal que renova sozinha, e só se o acesso acabou mesmo', async () => {
      expect(await run('subscription_expiring', { status: 'ACTIVE', currentPeriodEnd: future })).toBeNull();
      expect(await run('subscription_expiring', { status: 'ACTIVE', billingCycle: 'YEARLY', currentPeriodEnd: future })).not.toBeNull();
      expect(await run('subscription_expired', { status: 'ACTIVE', currentPeriodEnd: past })).not.toBeNull();
      expect(await run('subscription_expired', { status: 'ACTIVE', currentPeriodEnd: past }, 'PREMIUM')).toBeNull();
    });
  });
});

describe('automações', () => {
  it('roda uma vez por dia, só no horário, e repete se falhar', async () => {
    const emails = { queueEnabled: true, featureEnabled: () => false, enqueueMany: vi.fn(async () => 0) };
    const prisma = { subscription: { findMany: vi.fn().mockRejectedValueOnce(new Error('banco')).mockResolvedValue([]) }, emailMessage: { deleteMany: vi.fn() } };
    const lifecycle = new EmailLifecycleService(prisma as never, emails as never);
    expect(await lifecycle.run(new Date('2026-12-01T05:00:00Z'))).toBe(false);
    await expect(lifecycle.run(NOON)).rejects.toThrow('banco');
    expect(await lifecycle.run(NOON)).toBe(true);
    expect(await lifecycle.run(NOON)).toBe(false);
  });
});

describe('preferências e descadastro', () => {
  let row: any;
  let service: EmailPreferencesService;
  beforeEach(() => {
    row = null;
    const prisma = {
      user: { findUnique: async ({ where }: any) => (where.id === USER ? { id: USER } : null) },
      emailPreference: {
        findUnique: async () => row,
        upsert: async ({ update, create }: any) => {
          const defaults = { studyUpdates: true, reviewReminders: true, weeklySummary: true, reengagement: true, productNews: false, promotions: false, newsConsentAt: null, promotionConsentAt: null };
          const clean = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
          row = row ? { ...row, ...clean(update) } : { ...defaults, ...clean(create) };
          return row;
        },
      },
    };
    service = new EmailPreferencesService(prisma as never, { get: () => 'segredo' } as never);
  });

  it('guarda a data da autorização e a apaga quando ela é retirada', async () => {
    expect((await service.get(USER)).promotions).toBe(false);
    await service.update(USER, { promotions: true }, NOON);
    await service.update(USER, { promotions: true, weeklySummary: false }, new Date(NOON.getTime() + MIN));
    expect(row).toMatchObject({ promotions: true, promotionConsentAt: NOON, weeklySummary: false, newsConsentAt: null });
    await service.update(USER, { promotions: false });
    expect(row).toMatchObject({ promotions: false, promotionConsentAt: null });
  });

  it('descadastra só o tipo do link, ou todos os não essenciais', async () => {
    const token = createUnsubscribeToken('segredo', USER, 'weeklySummary');
    expect(await service.unsubscribe(token, false)).toEqual({ unsubscribed: ['Resumo semanal'] });
    expect(row).toMatchObject({ weeklySummary: false, reviewReminders: true });
    expect((await service.unsubscribe(token, true)).unsubscribed).toHaveLength(6);
    expect(Object.values(await service.get(USER))).not.toContain(true);
  });

  it('recusa token falso ou de conta que não existe mais', async () => {
    await expect(service.unsubscribe('x', false)).rejects.toThrow('não é válido');
    await expect(service.unsubscribe(createUnsubscribeToken('segredo', USER.replace('7d', '8d'), 'promotions'), false)).rejects.toThrow('não é válido');
  });
});

describe('comunicados', () => {
  const dto = { kind: 'product_news' as const, subject: 'Novidade', title: 'Novidade', body: 'Texto do comunicado.' };
  const build = (accountType: string, enabled = true) => {
    const enqueueMany = vi.fn(async (list: unknown[]) => list.length);
    const count = vi.fn(async (_args: { where: object }) => 2);
    const prisma = {
      user: { findUnique: async () => ({ accountType }), count, findMany: async () => [{ id: 'a' }, { id: 'b' }] },
      emailCampaign: { upsert: async () => ({ id: 'c1' }) },
    };
    return { enqueueMany, count, service: new EmailCampaignsService(prisma as never, { queueEnabled: enabled, featureEnabled: () => enabled, enqueueMany } as never) };
  };

  it('só a administração envia', async () => {
    await expect(build('TEACHER').service.publish('x', dto)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('simula por padrão e conta só quem autorizou', async () => {
    const { service, enqueueMany, count } = build('ADMIN');
    expect(await service.publish('x', dto)).toEqual({ dryRun: true, recipients: 2, queued: 0 });
    expect(enqueueMany).not.toHaveBeenCalled();
    expect(count.mock.calls[0][0].where).toMatchObject({ emailVerified: true, emailPreference: { productNews: true, newsConsentAt: { not: null } } });
  });

  it('envia com dryRun=false, uma mensagem por pessoa, e respeita o desligamento', async () => {
    const { service, enqueueMany } = build('ADMIN');
    expect(await service.publish('x', { ...dto, dryRun: false })).toMatchObject({ queued: 2 });
    expect(enqueueMany).toHaveBeenCalledWith([expect.objectContaining({ dedupeKey: 'campaign:c1:a' }), expect.objectContaining({ dedupeKey: 'campaign:c1:b' })]);
    await expect(build('ADMIN', false).service.publish('x', { ...dto, dryRun: false })).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
