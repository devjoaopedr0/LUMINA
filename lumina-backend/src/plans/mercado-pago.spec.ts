import { createHmac } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { PlanTier } from '@prisma/client';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService, paymentProviderFromEnv } from './billing.service';
import { MercadoPagoClient, MercadoPagoError } from './mercado-pago.client';
import { mercadoPagoSignatureMatches, notifiedPaymentId, paymentMismatch } from './mercado-pago-events';
import { MercadoPagoService } from './mercado-pago.service';
import { BillingWebhookController } from './plans.module';

const NOW = new Date('2026-12-30T15:00:00.000Z');
const SUB = '11111111-1111-4111-8111-111111111111';
const SECRET = 'segredo-de-teste';
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const student = { id: 'aluna-1', email: 'aluna@exemplo.com', accountType: 'STUDENT_INDEPENDENT', profile: null } as any;

const row = (over: object = {}): any => ({
  id: SUB, userId: 'aluna-1', tier: 'PREMIUM', status: 'PENDING', source: 'MERCADO_PAGO', billingCycle: 'MONTHLY', priceCents: 2990, invoiceUrl: 'https://mp.test/1',
  providerPreferenceId: 'pref-1', providerPaymentId: null, currentPeriodEnd: null, canceledAt: null, createdAt: NOW, billingType: null, installmentCount: null, founderNumber: null, ...over,
});
const paid = (over: object = {}): any => ({ id: 777, status: 'approved', external_reference: SUB, transaction_amount: 29.9, currency_id: 'BRL', date_approved: NOW.toISOString(), installments: 1, payment_type_id: 'bank_transfer', ...over });

/** Banco de uma linha só, com a trava do updateMany valendo de verdade. */
function setup(initial: any = row(), payment: any = paid(), accessUntil: Date | null = null) {
  const db = { sub: initial, events: [] as any[] };
  const subscription = {
    findFirst: vi.fn(async ({ where }: any) => (db.sub && (Array.isArray(where.status?.in) ? where.status.in.includes(db.sub.status) : where.status === db.sub.status) ? db.sub : null)),
    findUnique: vi.fn(async ({ where }: any) => (db.sub?.id === where.id ? db.sub : null)),
    create: vi.fn(async ({ data }: any) => (db.sub = row({ invoiceUrl: null, providerPreferenceId: null, ...data }))),
    update: vi.fn(async ({ data }: any) => (db.sub = { ...db.sub, ...data })),
    updateMany: vi.fn(async ({ data }: any) => {
      if (db.sub.providerPaymentId) return { count: 0 };
      db.sub = { ...db.sub, ...data };
      return { count: 1 };
    }),
    delete: vi.fn(async () => (db.sub = null)),
    count: vi.fn(async () => 0),
  };
  const prisma = { subscription, paymentWebhookEvent: { upsert: vi.fn(async (args: any) => db.events.push(args)) } } as any;
  const client = {
    createPreference: vi.fn(async () => ({ id: 'pref-novo', init_point: 'https://mp.test/novo' })),
    expirePreference: vi.fn(async () => ({})),
    getPayment: vi.fn(async () => payment),
    findPayments: vi.fn(async () => (payment ? [payment] : [])),
    refundPayment: vi.fn(async () => ({})),
    findCharges: vi.fn(async () => []),
    createPreapproval: vi.fn(async () => ({ id: 'assinatura-1', status: 'pending', init_point: 'https://mp.test/assinar' })),
  };
  const enqueue = vi.fn(async (_input: any) => true);
  const entitlements = { resolve: vi.fn(async () => ({ tier: PlanTier.FREE, accessUntil, isStudent: true })) } as any;
  const service = new MercadoPagoService(prisma, entitlements, { enqueue } as any);
  vi.spyOn(service as any, 'client').mockReturnValue(client);
  const billing = new BillingService(prisma, entitlements, { usage: vi.fn() } as any, { campaign: vi.fn() } as any, { enqueue } as any, service);
  return { db, prisma, client, enqueue, service, billing };
}

function signed(paymentId = '777', secret = SECRET) {
  const ts = '1798642800';
  const v1 = createHmac('sha256', secret).update(`id:${paymentId};request-id:req-1;ts:${ts};`).digest('hex');
  return { signature: `ts=${ts},v1=${v1}`, requestId: 'req-1', dataId: paymentId, type: 'payment' };
}
const body = { id: 1, type: 'payment', action: 'payment.updated', data: { id: '777' } };

beforeEach(() => {
  process.env.MERCADO_PAGO_ACCESS_TOKEN = 'token-de-teste';
  process.env.MERCADO_PAGO_WEBHOOK_SECRET = SECRET;
  process.env.PLAN_PREMIUM_MONTHLY_PRICE = '29.90';
  process.env.PLAN_PREMIUM_YEARLY_PRICE = '299,00';
  process.env.FRONTEND_URL = 'https://app.exemplo.com/';
});
afterEach(() => {
  for (const key of ['MERCADO_PAGO_ACCESS_TOKEN', 'MERCADO_PAGO_WEBHOOK_SECRET', 'PLAN_PREMIUM_MONTHLY_PRICE', 'PLAN_PREMIUM_YEARLY_PRICE', 'FRONTEND_URL', 'PAYMENT_PROVIDER']) delete process.env[key];
});

describe('regras do Mercado Pago', () => {
  it('é o provedor padrão; o Asaas volta pela configuração', () => {
    expect(paymentProviderFromEnv(undefined)).toBe('MERCADO_PAGO');
    expect(paymentProviderFromEnv('')).toBe('MERCADO_PAGO');
    expect(paymentProviderFromEnv('asaas')).toBe('ASAAS');
  });

  it('confere a assinatura do aviso', () => {
    const ok = signed();
    expect(mercadoPagoSignatureMatches(ok, SECRET)).toBe(true);
    expect(mercadoPagoSignatureMatches({ ...ok, dataId: '778' }, SECRET)).toBe(false);
    expect(mercadoPagoSignatureMatches({ ...ok, requestId: 'req-2' }, SECRET)).toBe(false);
    expect(mercadoPagoSignatureMatches(ok, 'outro')).toBe(false);
    expect(mercadoPagoSignatureMatches(ok, undefined)).toBe(false);
    for (const signature of [undefined, '', 'ts=1', 'v1=abc', 'ts=x,v1=00', `ts=1,v1=${'z'.repeat(64)}`]) expect(mercadoPagoSignatureMatches({ ...ok, signature }, SECRET)).toBe(false);
  });

  it('só segue avisos de pagamento e de contestação, com número válido', () => {
    expect(notifiedPaymentId('payment', '777', {})).toBe('777');
    expect(notifiedPaymentId('topic_chargebacks_wh', 'c1', { data: { payment_id: 777 } })).toBe('777');
    expect(notifiedPaymentId('merchant_order', '777', {})).toBeNull();
    expect(notifiedPaymentId('payment', '../users/me', {})).toBeNull();
    expect(notifiedPaymentId('payment', undefined, {})).toBeNull();
  });

  it('confere valor e moeda', () => {
    expect(paymentMismatch(paid(), 2990)).toBeNull();
    expect(paymentMismatch(paid({ transaction_amount: '29.90' }), 2990)).toBeNull();
    expect(paymentMismatch(paid({ transaction_amount: 1 }), 2990)).toMatch(/menor/);
    expect(paymentMismatch(paid({ transaction_amount: undefined }), 2990)).toMatch(/menor/);
    expect(paymentMismatch(paid({ currency_id: 'ARS' }), 2990)).toMatch(/moeda/);
  });
});

describe('cobrança', () => {
  it('cria um link só do aluno, com a referência da assinatura e sem dados pessoais', async () => {
    const { billing, client, db } = setup(null);
    const { subscription } = await billing.checkout(student, { cycle: 'YEARLY' }, NOW);
    expect(subscription).toMatchObject({ status: 'PENDING', source: 'MERCADO_PAGO', invoiceUrl: 'https://mp.test/novo', priceCents: 29900 });
    const [preference, key] = client.createPreference.mock.calls[0] as any[];
    expect(preference).toMatchObject({
      external_reference: db.sub.id, payment_methods: { installments: 12 }, auto_return: 'approved',
      items: [{ unit_price: 299, currency_id: 'BRL', quantity: 1 }], back_urls: { success: 'https://app.exemplo.com/app/plano' },
    });
    expect(key).toBe(db.sub.id);
    expect(JSON.stringify(preference)).not.toContain('aluna');
  });

  it('sem HTTPS (computador local) não manda endereço de retorno', async () => {
    process.env.FRONTEND_URL = 'http://localhost:5174';
    const { billing, client } = setup(null);
    await billing.checkout(student, { cycle: 'YEARLY' }, NOW);
    expect((client.createPreference.mock.calls[0] as any[])[0]).not.toHaveProperty('back_urls');
    expect((client.createPreference.mock.calls[0] as any[])[0].payment_methods).toEqual({ installments: 12 });
  });

  it('se o link falhar, não sobra cobrança pela metade', async () => {
    const { billing, client, db } = setup(null);
    client.createPreference.mockRejectedValue(new MercadoPagoError('fora do ar'));
    await expect(billing.checkout(student, { cycle: 'YEARLY' }, NOW)).rejects.toThrow('fora do ar');
    expect(db.sub).toBeNull();
  });

  it('mesma escolha devolve o mesmo link; outra escolha encerra o antigo', async () => {
    const { billing, client } = setup(row({ billingCycle: 'YEARLY', priceCents: 29900 }), null);
    expect((await billing.checkout(student, { cycle: 'YEARLY' }, NOW)).subscription.invoiceUrl).toBe('https://mp.test/1');
    expect(client.createPreference).not.toHaveBeenCalled();
    await billing.checkout(student, { cycle: 'MONTHLY' }, NOW);
    expect(client.expirePreference).toHaveBeenCalledWith('pref-1', NOW);
    expect(client.createPreapproval).toHaveBeenCalledTimes(1);
  });

  it('quem acabou de pagar não gera outra cobrança ao trocar de plano', async () => {
    const { billing, client, db } = setup();
    await expect(billing.checkout(student, { cycle: 'YEARLY' }, NOW)).rejects.toThrow('Você já tem o Premium');
    expect(client.createPreference).not.toHaveBeenCalled();
    expect(db.sub.status).toBe('ACTIVE');
  });

  it('o mês avulso renova só na última semana', async () => {
    const active = (end: Date) => row({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: end });
    await expect(setup(active(days(20))).billing.checkout(student, { cycle: 'MONTHLY' }, NOW)).rejects.toThrow('Você já tem o Premium');
    const late = setup(active(days(5)));
    await late.billing.checkout(student, { cycle: 'MONTHLY' }, NOW);
    expect(late.client.createPreapproval).toHaveBeenCalledTimes(1);
  });

  it('sem token ou sem preço, avisa que não está disponível', async () => {
    delete process.env.PLAN_PREMIUM_MONTHLY_PRICE;
    await expect(setup(null).billing.checkout(student, { cycle: 'MONTHLY' }, NOW)).rejects.toThrow('ainda não está disponível');
    delete process.env.MERCADO_PAGO_ACCESS_TOKEN;
    await expect(setup(null).billing.checkout(student, { cycle: 'YEARLY' }, NOW)).rejects.toThrow('ainda não está disponível');
  });
});

describe('aviso de pagamento', () => {
  it('assinatura errada: recusa sem consultar nem gravar', async () => {
    const { service, client, prisma } = setup();
    await expect(service.handleWebhook(signed('777', 'falso'), body, NOW)).rejects.toThrow('Assinatura do aviso inválida');
    expect(client.getPayment).not.toHaveBeenCalled();
    expect(prisma.paymentWebhookEvent.upsert).not.toHaveBeenCalled();
  });

  it('aprovado: libera um mês, avisa por e-mail e encerra o link', async () => {
    const { service, client, db, enqueue } = setup();
    await service.handleWebhook(signed(), body, NOW);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', providerPaymentId: '777', invoiceUrl: null, billingType: 'bank_transfer' });
    expect(db.sub.currentPeriodEnd.toISOString()).toBe('2027-01-30T15:00:00.000Z');
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ kind: 'payment_confirmed', dedupeKey: 'payment:777' }));
    expect(client.expirePreference).toHaveBeenCalledTimes(1);
  });

  it('avisos repetidos e simultâneos não somam período', async () => {
    const { service, db, enqueue } = setup();
    await Promise.all([service.handleWebhook(signed(), body, NOW), service.handleWebhook(signed(), body, NOW)]);
    await service.handleWebhook(signed(), body, days(1));
    expect(db.sub.currentPeriodEnd.toISOString()).toBe('2027-01-30T15:00:00.000Z');
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('quem ainda tem acesso ganha o período a partir do fim dele', async () => {
    const { service, db } = setup(row({ billingCycle: 'YEARLY', priceCents: 29900 }), paid({ transaction_amount: 299, installments: 6 }), new Date('2027-02-10T00:00:00.000Z'));
    await service.handleWebhook(signed(), body, NOW);
    expect(db.sub.currentPeriodEnd.toISOString()).toBe('2028-02-10T00:00:00.000Z');
    expect(db.sub.installmentCount).toBe(6);
  });

  it.each([
    ['valor menor', paid({ transaction_amount: 1 })],
    ['outra moeda', paid({ currency_id: 'USD' })],
    ['pendente', paid({ status: 'pending' })],
    ['em análise', paid({ status: 'in_process' })],
    ['recusado', paid({ status: 'rejected' })],
    ['sem referência', paid({ external_reference: null })],
    ['de outra assinatura', paid({ external_reference: SUB.replace(/1/g, '2') })],
  ])('não libera: %s', async (_name, payment) => {
    const { service, db } = setup(row(), payment);
    expect(await service.handleWebhook(signed(), body, NOW)).toEqual({ received: true });
    expect(db.sub).toMatchObject({ status: 'PENDING', providerPaymentId: null, currentPeriodEnd: null });
  });

  it('segundo pagamento da mesma cobrança não soma e fica registrado', async () => {
    const { service, db } = setup(row({ status: 'ACTIVE', providerPaymentId: '111', currentPeriodEnd: days(30) }));
    await service.handleWebhook(signed(), body, NOW);
    expect(db.sub.currentPeriodEnd).toEqual(days(30));
    expect(db.events[0].create.error).toMatch(/em dobro/);
  });

  it('link antigo pago depois de cancelado ainda libera: o dinheiro entrou', async () => {
    const { service, db } = setup(row({ status: 'CANCELED', canceledAt: NOW }));
    await service.handleWebhook(signed(), body, NOW);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', canceledAt: null });
  });

  it.each(['refunded', 'charged_back'])('%s encerra o acesso na hora', async (status) => {
    const { service, db } = setup(row({ status: 'ACTIVE', providerPaymentId: '777', currentPeriodEnd: days(20) }), paid({ status }));
    await service.handleWebhook(signed(), body, NOW);
    expect(db.sub).toMatchObject({ status: 'CANCELED', currentPeriodEnd: NOW });
  });

  it('pagamento inventado (simulação do painel) responde ok; Mercado Pago fora do ar pede reenvio', async () => {
    const { service, client, db } = setup();
    client.getPayment.mockRejectedValueOnce(new MercadoPagoError('x', 404));
    expect(await service.handleWebhook(signed(), body, NOW)).toEqual({ received: true });
    client.getPayment.mockRejectedValueOnce(new MercadoPagoError('fora do ar', 503));
    await expect(service.handleWebhook(signed(), body, NOW)).rejects.toThrow('fora do ar');
    expect(db.sub.status).toBe('PENDING');
  });
});

describe('volta para a tela e cancelamento', () => {
  it('a tela confere o pagamento sem depender do aviso, no máximo a cada 15 s', async () => {
    const { billing, client } = setup(row(), null);
    await billing.me('aluna-1', NOW);
    await billing.me('aluna-1', new Date(NOW.getTime() + 5000));
    expect(client.findPayments).toHaveBeenCalledTimes(1);
    client.findPayments.mockResolvedValue([paid({ id: 9, status: 'rejected' }), paid()]);
    const me = await billing.me('aluna-1', new Date(NOW.getTime() + 16_000));
    expect(me.billing?.status).toBe('ACTIVE');
    expect(me.checkout.provider).toBe('MERCADO_PAGO');
  });

  it('Mercado Pago fora do ar não derruba a tela', async () => {
    const { billing, client } = setup();
    client.findPayments.mockRejectedValue(new MercadoPagoError('fora do ar'));
    expect((await billing.me('aluna-1', NOW)).billing?.status).toBe('PENDING');
  });

  it('cancela o que não foi pago; se acabou de pagar, não cancela', async () => {
    const open = setup(row(), null);
    expect((await open.billing.cancel('aluna-1', NOW)).subscription.status).toBe('CANCELED');
    expect(open.client.refundPayment).not.toHaveBeenCalled();
    const just = setup();
    await expect(just.billing.cancel('aluna-1', NOW)).rejects.toThrow('acabou de ser confirmado');
    expect(just.db.sub.status).toBe('ACTIVE');
  });

  it('até 7 dias da aprovação estorna tudo; depois não', async () => {
    const active = row({ status: 'ACTIVE', providerPaymentId: '777', currentPeriodEnd: days(25), createdAt: days(-20) });
    const early = setup(active, paid({ date_approved: days(-6).toISOString() }));
    expect(await early.billing.cancel('aluna-1', NOW)).toMatchObject({ refunded: true, subscription: { status: 'CANCELED' } });
    expect(early.client.refundPayment).toHaveBeenCalledWith('777', SUB);
    const late = setup(active, paid({ date_approved: days(-8).toISOString() }));
    await expect(late.billing.cancel('aluna-1', NOW)).rejects.toThrow('7 primeiros dias');
    expect(late.client.refundPayment).not.toHaveBeenCalled();
    expect(late.db.sub.status).toBe('ACTIVE');
  });
});

describe('rota do aviso', () => {
  it('lê o data.id da URL e os cabeçalhos de verdade, sem login', async () => {
    const { service, billing, db } = setup();
    const module = await Test.createTestingModule({
      controllers: [BillingWebhookController],
      providers: [{ provide: BillingService, useValue: billing }, { provide: MercadoPagoService, useValue: service }],
    }).compile();
    const app = module.createNestApplication();
    await app.init();
    const send = (signature: string) =>
      request(app.getHttpServer()).post('/billing/webhooks/mercado-pago?data.id=777&type=payment').set({ 'x-signature': signature, 'x-request-id': 'req-1' }).send(body);
    await send('ts=1,v1=00').expect(401);
    expect(db.sub.status).toBe('PENDING');
    await send(signed().signature).expect(200, { received: true });
    expect(db.sub.status).toBe('ACTIVE');
    await app.close();
  });
});

describe('cliente HTTP', () => {
  it('manda o token só no cabeçalho e não repassa a mensagem técnica', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: any) => new Response(JSON.stringify({ message: 'invalid access token' }), { status: 401 }));
    await expect(new MercadoPagoClient('token-x', fetchMock as any).findPayments(SUB)).rejects.toThrow('O Mercado Pago não aceitou a operação');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain(`https://api.mercadopago.com/v1/payments/search?`);
    expect(url).toContain(`external_reference=${SUB}`);
    expect(url).not.toContain('token-x');
    expect(init.headers.Authorization).toBe('Bearer token-x');
  });

  it('o estorno leva a chave que impede estornar duas vezes', async () => {
    const fetchMock = vi.fn(async (_url: string, _init: any) => new Response('{}', { status: 201 }));
    await new MercadoPagoClient('t', fetchMock as any).refundPayment('777', SUB);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.mercadopago.com/v1/payments/777/refunds');
    expect(fetchMock.mock.calls[0][1].headers['X-Idempotency-Key']).toBe(SUB);
  });
});
