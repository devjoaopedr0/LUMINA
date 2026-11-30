import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { billingEmailFor } from './billing-emails';
import { CONSENT_KEYS, DEFAULT_PREFERENCES, EMAIL_CATALOG, EMAIL_RULES, PREFERENCE_KEYS, emailSpec } from './email-catalog';
import { readEmailConfig } from './email-config';
import { BrevoProvider, EmailProviderError, NullProvider, OutgoingEmail, ResendProvider, createEmailProvider } from './email-provider';
import { appLink, greeting, renderEmail } from './email-template';
import { CampaignDto, UpdateEmailPreferencesDto } from './email.dto';
import { EmailService, isDeliverable } from './email.service';
import { SlidingWindowLimiter } from './sliding-window-limiter';
import { createUnsubscribeToken, readUnsubscribeToken } from './unsubscribe-token';
import { WeeklyNumbers, formatMinutes, hasEnoughForSummary, isMondayBrt, lastWeekStart, weeklyFacts } from './weekly-summary';

const KEY = 'chave-secreta-de-teste';
const mail: OutgoingEmail = {
  idempotencyKey: '7d9f6c1e-0f7b-4a52-9f0e-0c8f3f8b7a11', kind: 'welcome', category: 'ESSENTIAL',
  from: { name: 'LUMINA', email: 'notificacoes@luminaeduapp.com.br' }, replyTo: 'suporte@luminaeduapp.com.br',
  to: 'aluna@escola.com.br', subject: 'Oi', html: '<p>Oi</p>', text: 'Oi',
};
const reply = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status, headers }));
const brevo = (fetchFn: unknown) => new BrevoProvider(KEY, 1000, fetchFn as typeof fetch);
const failure = async (run: Promise<unknown>) => (await run.catch((e: unknown) => e)) as EmailProviderError;

describe('Brevo', () => {
  it('monta a requisição no formato da API', async () => {
    const fetchFn = reply(201, { messageId: '<abc@relay>' });
    expect(await brevo(fetchFn).send(mail)).toEqual({ messageId: '<abc@relay>' });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe(KEY);
    expect(JSON.parse(init.body as string)).toEqual({
      sender: mail.from, to: [{ email: mail.to }], replyTo: { email: mail.replyTo }, subject: 'Oi', htmlContent: '<p>Oi</p>', textContent: 'Oi',
      headers: { idempotencyKey: mail.idempotencyKey }, tags: ['essential', 'welcome'],
    });
  });

  it('trata a chave já usada como enviada, sem duplicar', async () => {
    expect(await brevo(reply(400, { code: 'duplicate_parameter', message: 'x' })).send(mail)).toEqual({ messageId: null });
  });

  it.each([
    [401, {}, 'configuration'], [403, {}, 'configuration'], [400, { code: 'not_enough_credits' }, 'configuration'],
    [400, { code: 'invalid_parameter' }, 'permanent'], [429, {}, 'transient'], [503, {}, 'ambiguous'],
  ])('classifica o status %i', async (status, body, expected) => {
    expect((await failure(brevo(reply(status, body)).send(mail))).failure).toBe(expected);
  });

  it('respeita a espera pedida pelo limite de uso', async () => {
    expect((await failure(brevo(reply(429, {}, { 'x-sib-ratelimit-reset': '90' })).send(mail))).retryAfterMs).toBe(90_000);
  });

  it('sem resposta (tempo esgotado) é ambíguo', async () => {
    const never = (_: string, init: RequestInit) => new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)));
    expect(await failure(new BrevoProvider(KEY, 20, never as typeof fetch).send(mail))).toMatchObject({ failure: 'ambiguous', code: 'timeout' });
  });

  it('o erro não carrega a chave, o destinatário nem o texto da resposta', async () => {
    const error = await failure(brevo(reply(400, { code: `x ${mail.to} <b>`, message: `${mail.to} ${KEY}` })).send(mail));
    expect(`${error.message} ${error.code}`).not.toMatch(/aluna@|chave-secreta/);
  });
});

describe('provedores e configuração', () => {
  const config = (env: Record<string, string>, nodeEnv = 'development') => readEmailConfig((key) => env[key], nodeEnv);

  it('os testes nunca usam um provedor real', () => {
    const full = config({ EMAIL_ENABLED: 'true', EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'x' });
    expect(createEmailProvider(full)).toBeInstanceOf(NullProvider);
    expect(createEmailProvider(full, {})).toBeInstanceOf(BrevoProvider);
  });

  it('o Resend continua disponível', async () => {
    const fetchFn = reply(200, { id: 'r1' });
    expect(await new ResendProvider(KEY, 'Lumina <a@b.com>', 1000, fetchFn as never).send(mail)).toEqual({ messageId: 'r1' });
  });

  it('só liga tudo com EMAIL_ENABLED=true', () => {
    expect(config({}).mode).toBe('off');
    expect(config({ RESEND_API_KEY: 'x' }).mode).toBe('auth-only');
    expect(config({ RESEND_API_KEY: 'x', EMAIL_ENABLED: 'false' }).mode).toBe('off');
    expect(config({ EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'x' }).mode).toBe('off');
    expect(config({ EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'x', EMAIL_ENABLED: 'true' }).mode).toBe('full');
  });

  it('configuração incompleta desliga e explica, sem derrubar a API', () => {
    expect(config({ EMAIL_ENABLED: 'true', EMAIL_PROVIDER: 'brevo' })).toMatchObject({ mode: 'off', problem: expect.stringContaining('BREVO_API_KEY') });
    const prod = config({ EMAIL_ENABLED: 'true', EMAIL_PROVIDER: 'preview' }, 'production');
    expect(prod).toMatchObject({ mode: 'off', problem: expect.any(String) });
    expect(createEmailProvider(prod, { NODE_ENV: 'production' })).toBeNull();
  });

  it('automações nascem desligadas', () => {
    expect(Object.values(config({ EMAIL_ENABLED: 'true', EMAIL_PROVIDER: 'preview' }).features)).not.toContain(true);
  });

  it('as novas tentativas cabem no prazo da chave da Brevo', () => {
    expect(EMAIL_RULES.retryDelaysMinutes.reduce((a, b) => a + b, 0)).toBeLessThan(EMAIL_RULES.idempotencyMinutes);
    expect(EMAIL_RULES.idempotencyMinutes).toBeLessThan(30);
  });
});

describe('catálogo', () => {
  it('todo e-mail não essencial tem preferência; nenhum essencial pode ser desligado', () => {
    for (const [kind, spec] of Object.entries(EMAIL_CATALOG)) {
      const preference = 'preference' in spec ? spec.preference : undefined;
      if (spec.category === 'ESSENTIAL') expect(preference, kind).toBeUndefined();
      else expect(PREFERENCE_KEYS, kind).toContain(preference);
    }
    expect(emailSpec('constructor')).toBeNull();
  });

  it('novidades e ofertas exigem autorização', () => {
    for (const key of CONSENT_KEYS) expect(DEFAULT_PREFERENCES[key]).toBe(false);
  });
});

describe('modelo de e-mail', () => {
  const footer = { supportEmail: 'suporte@luminaeduapp.com.br' };
  const content = { subject: 'Assunto', preheader: 'p', title: 'Título', paragraphs: ['Texto'] };

  it('escapa todo conteúdo dinâmico', () => {
    const bad = '<script>alert(1)</script>';
    const { html } = renderEmail({ ...content, title: bad, paragraphs: [bad], facts: [{ label: bad, value: bad }], list: { title: bad, items: [bad] }, code: bad, note: bad, preheader: bad }, footer);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('não deixa quebrar linha no assunto', () => {
    expect(renderEmail({ ...content, subject: 'Oi\r\nBcc: outro@x.com' }, footer).subject).toBe('Oi Bcc: outro@x.com');
  });

  it('tem versão em texto com o código, os números e o link', () => {
    const { text } = renderEmail({ ...content, code: '123456', facts: [{ label: 'Tempo', value: '2 h' }], cta: { label: 'Abrir', url: 'https://x.com/app' } }, { ...footer, unsubscribeUrl: 'https://x.com/descadastrar?token=t' });
    for (const part of ['Título', '123456', 'Tempo: 2 h', 'Abrir: https://x.com/app', 'Descadastrar: https://x.com/descadastrar?token=t']) expect(text).toContain(part);
    expect(text).not.toContain('<');
  });

  it('usa só HTML compatível com programas de e-mail', () => {
    const { html } = renderEmail({ ...content, cta: { label: 'Abrir', url: 'https://x.com' } }, footer);
    expect(html).toContain('role="presentation"');
    expect(html).toContain('max-width:600px');
    expect(html).not.toMatch(/<style|display:\s*(flex|grid)|<script|<svg|var\(--/);
    expect(html).not.toContain('Descadastrar');
  });

  it('os links só apontam para o próprio app', () => {
    expect(appLink('https://app.luminaeduapp.com.br', '/app/plano', { a: 'b c' })).toBe('https://app.luminaeduapp.com.br/app/plano?a=b+c');
    for (const path of ['https://golpe.com', '//golpe.com', '/\\golpe.com', 'javascript:alert(1)']) expect(() => appLink('https://x.com', path)).toThrow();
  });

  it('o nome não serve para colocar link na saudação', () => {
    expect(greeting('Ana Júlia')).toBe('Olá, Ana Júlia!');
    for (const name of ['acesse golpe.com', 'http://x', null, '', 'a'.repeat(50)]) expect(greeting(name)).toBe('Olá!');
  });
});

describe('destinatário', () => {
  it.each([
    ['ana@gmail.com', true], ['x@demo.lumina.dev', false], ['x@LUMINA.dev', false], ['x@naolumina.dev', true],
    ['x@example.com', false], ['x@escola.test', false], ['sem-arroba', false], ['a@b.com\r\nBcc: c@d.com', false],
  ])('%j -> %s', (email, expected) => expect(isDeliverable(email, ['lumina.dev'])).toBe(expected));
});

describe('descadastro', () => {
  const user = '7d9f6c1e-0f7b-4a52-9f0e-0c8f3f8b7a11';
  it('aceita só o token assinado, para aquela pessoa e aquele tipo', () => {
    const token = createUnsubscribeToken('segredo', user, 'weeklySummary');
    expect(readUnsubscribeToken('segredo', token)).toEqual({ userId: user, key: 'weeklySummary' });
    expect(readUnsubscribeToken('outro', token)).toBeNull();
    expect(readUnsubscribeToken('segredo', token.replace('weeklySummary', 'promotions'))).toBeNull();
    expect(readUnsubscribeToken('segredo', token.replace(user, user.replace('7d', '8d')))).toBeNull();
    for (const bad of ['', 'a.b.c', `${token}x`]) expect(readUnsubscribeToken('segredo', bad)).toBeNull();
  });
});

describe('resumo semanal', () => {
  const none: WeeklyNumbers = { minutes: 0, answered: 0, correct: 0, previousAnswered: 0, previousCorrect: 0, simulations: 0, flashcards: 0, pendingReviews: 9, subjects: [] };

  it('sem estudo não há resumo, mesmo com pendências', () => {
    expect(hasEnoughForSummary(none)).toBe(false);
    expect(hasEnoughForSummary({ ...none, simulations: 1 })).toBe(true);
  });

  it('mostra só o que existe e compara só com dados suficientes', () => {
    const labels = (n: Partial<WeeklyNumbers>) => weeklyFacts({ ...none, pendingReviews: 0, ...n }).map((f) => `${f.label}=${f.value}`);
    expect(labels({ minutes: 95 })).toEqual(['Tempo de estudo=1 h 35 min']);
    expect(labels({ answered: 9, correct: 9, previousAnswered: 50 })).toEqual(['Questões respondidas=9']);
    expect(labels({ answered: 20, correct: 15, previousAnswered: 10, previousCorrect: 5 })).toEqual(['Questões respondidas=20', 'Acerto nas questões=75%', 'Acerto na semana anterior=50%']);
    expect(formatMinutes(120)).toBe('2 h');
  });

  it('usa a última semana fechada, no fuso de Brasília', () => {
    expect(lastWeekStart(new Date('2026-11-30T12:00:00Z')).toISOString()).toBe('2026-11-23T03:00:00.000Z');
    // Domingo, 23h em Brasília (já é segunda em UTC).
    expect(lastWeekStart(new Date('2026-11-30T02:00:00Z')).toISOString()).toBe('2026-11-16T03:00:00.000Z');
    expect(isMondayBrt(new Date('2026-11-30T02:00:00Z'))).toBe(false);
    expect(isMondayBrt(new Date('2026-11-30T12:00:00Z'))).toBe(true);
  });
});

describe('e-mails de assinatura', () => {
  const sub = (status: string, billingCycle = 'MONTHLY') => ({ id: 's1', status, billingCycle }) as never;
  const event = (name: string, id = 'pay_1') => ({ id: 'evt', event: name, payment: { id } });

  it('CONFIRMED e RECEIVED da mesma cobrança geram um e-mail só', () => {
    const first = billingEmailFor(sub('PENDING'), event('PAYMENT_CONFIRMED'), true);
    const second = billingEmailFor(sub('ACTIVE'), event('PAYMENT_RECEIVED'), true);
    expect(first?.kind).toBe('payment_confirmed');
    expect(second?.dedupeKey).toBe(first?.dedupeKey);
  });

  it('cobrança nova numa assinatura ativa é renovação', () => {
    expect(billingEmailFor(sub('ACTIVE'), event('PAYMENT_CONFIRMED', 'pay_2'), true)).toMatchObject({ kind: 'subscription_renewed', dedupeKey: 'payment:pay_2' });
  });

  it('as parcelas do anual não viram 12 e-mails', () => {
    const keys = ['p1', 'p2', 'p3'].map((id) => billingEmailFor(sub('ACTIVE', 'YEARLY'), event('PAYMENT_CONFIRMED', id), true)?.dedupeKey);
    expect(new Set(keys).size).toBe(1);
    expect(billingEmailFor(sub('PAST_DUE', 'YEARLY'), event('PAYMENT_CONFIRMED', 'p4'), true)?.dedupeKey).toBe('payment:p4');
  });

  it('mapeia os demais eventos e ignora o que não muda nada', () => {
    expect(billingEmailFor(sub('ACTIVE'), event('PAYMENT_OVERDUE'), true)?.kind).toBe('payment_failed');
    expect(billingEmailFor(sub('PENDING'), event('PAYMENT_OVERDUE'), false)).toBeNull();
    expect(billingEmailFor(sub('PENDING'), event('PAYMENT_CREDIT_CARD_CAPTURE_REFUSED'), false)?.kind).toBe('payment_refused');
    expect(billingEmailFor(sub('ACTIVE'), event('PAYMENT_REFUNDED'), true)?.kind).toBe('payment_refunded');
    expect(billingEmailFor(sub('ACTIVE'), event('SUBSCRIPTION_DELETED'), true)?.kind).toBe('subscription_cancelled');
    expect(billingEmailFor(sub('CANCELED'), event('SUBSCRIPTION_DELETED'), false)).toBeNull();
    expect(billingEmailFor(sub('ACTIVE'), event('PAYMENT_CREATED'), true)).toBeNull();
  });
});

describe('validação e limites', () => {
  const errors = (type: new () => object, body: object) =>
    validateSync(plainToInstance(type, body, { enableImplicitConversion: true }), { whitelist: true, forbidNonWhitelisted: true });

  it('o texto "false" é recusado em vez de virar true', () => {
    expect(errors(UpdateEmailPreferencesDto, { promotions: 'false' })).toHaveLength(1);
    expect(errors(UpdateEmailPreferencesDto, { promotions: false })).toHaveLength(0);
  });

  it('não existe opção para desligar e-mails essenciais', () => {
    expect(errors(UpdateEmailPreferencesDto, { security: false })).toHaveLength(1);
  });

  it('comunicado só aceita link interno e assunto de uma linha', () => {
    const ok = { kind: 'product_news', subject: 'Novidade', title: 'Novidade', body: 'Um texto com tamanho suficiente.' };
    expect(errors(CampaignDto, { ...ok, ctaPath: '/app/simulados?x=1' })).toHaveLength(0);
    expect(errors(CampaignDto, { ...ok, ctaPath: '//golpe.com' })).toHaveLength(1);
    expect(errors(CampaignDto, { ...ok, subject: 'Oi pessoal\nBcc: x' })).toHaveLength(1);
    expect(errors(CampaignDto, { ...ok, dryRun: 'false' })).toHaveLength(1);
  });

  it('o limite é por chave e volta depois da janela', () => {
    const limiter = new SlidingWindowLimiter(2, 1000);
    expect([limiter.allow('a', 0), limiter.allow('a', 1), limiter.allow('a', 2), limiter.allow('b', 2), limiter.allow('a', 1500)]).toEqual([true, true, false, true, true]);
  });
});

describe('EmailService', () => {
  class TestService extends EmailService {
    static send = vi.fn();
    protected directRetryMs = 1;
    protected createProvider() {
      return { name: 'brevo', send: TestService.send };
    }
  }
  const build = (env: Record<string, string>, prisma: object = {}) => {
    TestService.send.mockReset();
    return new TestService(prisma as never, { get: (key: string) => ({ JWT_SECRET: 'segredo', ...env })[key] } as never);
  };
  const FULL = { EMAIL_ENABLED: 'true', EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'x', FRONTEND_URL: 'https://app.teste.com.br' };
  const content = { subject: 'S', preheader: 'P', title: 'T', paragraphs: [] };

  it('desligado, nada entra na fila (ligar depois não dispara e-mails antigos)', async () => {
    const createMany = vi.fn();
    expect(await build({}, { emailMessage: { createMany } }).enqueue({ kind: 'welcome', userId: 'u', dedupeKey: 'k' })).toBe(false);
    expect(createMany).not.toHaveBeenCalled();
  });

  it('falha ao entrar na fila não derruba quem pediu', async () => {
    const createMany = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { code: 'P2021' }));
    await expect(build(FULL, { emailMessage: { createMany } }).enqueue({ kind: 'welcome', userId: 'u', dedupeKey: 'k' })).resolves.toBe(false);
  });

  it('envio direto tenta de novo com a mesma chave, e não insiste em erro definitivo', async () => {
    const service = build(FULL);
    TestService.send.mockRejectedValueOnce(new EmailProviderError('ambiguous', 'timeout')).mockResolvedValue({ messageId: '1' });
    await service.sendDirect('password_reset', 'ana@escola.com.br', content);
    expect(TestService.send).toHaveBeenCalledTimes(2);
    expect(TestService.send.mock.calls[0][0].idempotencyKey).toBe(TestService.send.mock.calls[1][0].idempotencyKey);

    TestService.send.mockReset().mockRejectedValue(new EmailProviderError('permanent', '400'));
    await expect(service.sendDirect('password_reset', 'ana@escola.com.br', content)).rejects.toThrow();
    expect(TestService.send).toHaveBeenCalledTimes(1);
  });

  it('nunca envia de verdade para contas de demonstração', async () => {
    await expect(build(FULL).sendDirect('password_reset', 'x@demo.lumina.dev', content)).rejects.toMatchObject({ code: 'invalid_recipient' });
    expect(TestService.send).not.toHaveBeenCalled();
  });

  it('cada tipo usa o seu remetente, e só não essenciais têm descadastro', async () => {
    const service = build(FULL);
    TestService.send.mockResolvedValue({ messageId: null });
    const base = { idempotencyKey: 'k', kind: 'x', to: 'ana@escola.com.br', content };
    await service.deliver({ ...base, category: 'ESSENTIAL', sender: 'support' });
    await service.deliver({ ...base, category: 'PROMOTIONAL', sender: 'contact', unsubscribe: { userId: mail.idempotencyKey, key: 'promotions' } });
    const [first, second] = TestService.send.mock.calls.map(([sent]) => sent);
    expect(first.from.email).toBe('suporte@luminaeduapp.com.br');
    expect(first.text).not.toContain('Descadastrar');
    expect(second.from.email).toBe('contato@luminaeduapp.com.br');
    expect(second.text).toContain('https://app.teste.com.br/descadastrar?token=');
  });
});
