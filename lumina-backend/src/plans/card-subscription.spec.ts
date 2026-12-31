import { createHmac } from 'node:crypto';
import { PlanTier } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from './billing.service';
import { cardDetails, endOfYearCharge, mercadoPagoPublicKeyFromEnv } from './card-subscription';
import { MercadoPagoError } from './mercado-pago.client';
import { MercadoPagoService } from './mercado-pago.service';

const NOW = new Date('2026-12-31T15:00:00.000Z');
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW.getTime() + days * DAY);
const SUB = '11111111-1111-4111-8111-111111111111';
const REMOTE = '2c938084726fca480172750000000000';
const SECRET = 'segredo-de-teste';
const PUBLIC_KEY = 'APP_USR-11111111-2222-3333-4444-555555555555';
const student = { id: 'aluna-1', email: 'aluna@exemplo.com', accountType: 'STUDENT_INDEPENDENT', profile: null } as any;
const CARD = { cardToken: 'token-do-cartao-123', cardBrand: 'visa', cardLast4: '4242', deviceId: 'aparelho.1' };

const row = (over: any = {}, details: object = {}): any => ({
  id: SUB, userId: 'aluna-1', tier: 'PREMIUM', status: 'ACTIVE', source: 'MERCADO_PAGO', billingType: 'CARD', billingCycle: 'YEARLY', installmentCount: 12, priceCents: 35880, invoiceUrl: null,
  providerSubscriptionId: REMOTE, providerPreferenceId: null, providerPaymentId: '1', currentPeriodEnd: at(20), canceledAt: null, createdAt: NOW, founderNumber: null,
  note: JSON.stringify({ card: { brand: 'visa', last4: '4242' }, ...details }), ...over,
});
const charge = (id: number, days: number, status = 'approved', amount = 29.9): any => ({
  id: id + 1000, preapproval_id: REMOTE, status: status === 'rejected' ? 'recycling' : 'processed', debit_date: at(days).toISOString(), transaction_amount: amount, currency_id: 'BRL', payment: { id, status },
});
/** `count` cobranças mensais, a última hoje. */
const months = (count: number) => Array.from({ length: count }, (_, i) => charge(i + 1, -30 * (count - 1 - i)));

function setup(sub: any = null, charges: any[] = [], accessUntil: Date | null = null) {
  const db = { sub, twin: 0 };
  const mp = { status: 'authorized', charges, found: null as any };
  const matches = (where: any) => db.sub && Object.entries(where).every(([key, value]) => db.sub[key] === value);
  const subscription = {
    findFirst: vi.fn(async ({ where }: any) => (db.sub && (Array.isArray(where.status?.in) ? where.status.in.includes(db.sub.status) : where.status === db.sub.status) ? db.sub : null)),
    findUnique: vi.fn(async ({ where }: any) => (matches(where) ? db.sub : null)),
    findMany: vi.fn(async (_args: any) => (db.sub ? [db.sub] : [])),
    create: vi.fn(async ({ data }: any) => (db.sub = row({ providerSubscriptionId: null, providerPaymentId: null, currentPeriodEnd: null, ...data }))),
    update: vi.fn(async ({ data }: any) => (db.sub = { ...db.sub, ...data })),
    updateMany: vi.fn(async ({ where, data }: any) => {
      if (!matches(where)) return { count: 0 };
      db.sub = { ...db.sub, ...data };
      return { count: 1 };
    }),
    delete: vi.fn(async () => (db.sub = null)),
    count: vi.fn(async ({ where }: any) => (where.billingType ? db.twin : 0)),
  };
  const remote = () => ({ id: REMOTE, status: mp.status, external_reference: SUB, next_payment_date: at(30).toISOString(), auto_recurring: {} });
  const client = {
    createPreapproval: vi.fn(async (_input: any, _headers: any): Promise<any> => remote()),
    getPreapproval: vi.fn(async () => remote()),
    findPreapproval: vi.fn(async () => mp.found),
    updatePreapproval: vi.fn(async (_id: string, input: any, _headers?: any) => { if (input.status) mp.status = input.status; return remote(); }),
    cancelPreapproval: vi.fn(async () => { mp.status = 'cancelled'; }),
    findCharges: vi.fn(async () => mp.charges),
    getPayment: vi.fn(async (id: string) => ({ id, status: 'approved' })),
    refundPayment: vi.fn(async () => ({})),
    createPayment: vi.fn(async (_input: any, _key: string): Promise<any> => ({ id: 555, status: 'pending', point_of_interaction: { transaction_data: { qr_code: '000201-pix', qr_code_base64: 'QR==' } } })),
    cancelPayment: vi.fn(async (_id: string) => ({})),
    findPayments: vi.fn(async (): Promise<any[]> => []),
    createPreference: vi.fn(async () => ({ id: 'pref-1', init_point: 'https://mp.test/pagar' })),
    expirePreference: vi.fn(async () => ({})),
  };
  const enqueue = vi.fn(async (_input: any) => true);
  const entitlements = { resolve: vi.fn(async () => ({ tier: PlanTier.FREE, accessUntil, isStudent: true })) } as any;
  const prisma = { subscription, paymentWebhookEvent: { upsert: vi.fn(async () => ({})) } } as any;
  const service = new MercadoPagoService(prisma, entitlements, { enqueue } as any);
  vi.spyOn(service as any, 'client').mockReturnValue(client);
  const billing = new BillingService(prisma, entitlements, { usage: vi.fn() } as any, { campaign: vi.fn() } as any, { enqueue } as any, service, {} as any);
  return { db, mp, client, service, billing, kinds: () => enqueue.mock.calls.map(([email]) => email.kind) };
}

const signed = (type: string, id: string) => ({ signature: `ts=1,v1=${createHmac('sha256', SECRET).update(`id:${id};request-id:r;ts:1;`).digest('hex')}`, requestId: 'r', dataId: id, type });

const ENV = {
  MERCADO_PAGO_ACCESS_TOKEN: 'token-de-teste', MERCADO_PAGO_PUBLIC_KEY: PUBLIC_KEY, MERCADO_PAGO_WEBHOOK_SECRET: SECRET, PLAN_PREMIUM_MONTHLY_PRICE: '36.99', PLAN_PREMIUM_YEARLY_PRICE: '358.80',
  MERCADO_PAGO_YEARLY_LINK: 'https://mpago.li/anual', FRONTEND_URL: 'https://app.exemplo.com',
};
beforeEach(() => { Object.assign(process.env, ENV); });
afterEach(() => { for (const key of Object.keys(ENV)) delete process.env[key]; });

describe('chave pública', () => {
  it('só sai no formato certo: o Access Token colado por engano fica de fora', async () => {
    expect((await setup().billing.me('aluna-1', NOW)).checkout.card).toEqual({ publicKey: PUBLIC_KEY, yearlyChargeCents: 2990, yearlyCharges: 12 });
    expect(mercadoPagoPublicKeyFromEnv({ MERCADO_PAGO_PUBLIC_KEY: 'APP_USR-1234567890123456-123199-abcdefabcdefabcdefabcdefabcdefab-123456789' })).toBeNull();
    delete process.env.MERCADO_PAGO_PUBLIC_KEY;
    const { billing } = setup();
    expect((await billing.me('aluna-1', NOW)).checkout.card).toBeNull();
    await expect(billing.checkout(student, { cycle: 'YEARLY', ...CARD }, NOW)).rejects.toThrow('não está disponível');
  });
});

describe('assinar com o cartão no app', () => {
  it('anual: 12 cobranças mensais, sem link fixo, e guarda só o final do cartão', async () => {
    const { billing, client, db } = setup();
    const { subscription } = await billing.checkout(student, { cycle: 'YEARLY', ...CARD }, NOW);
    expect(client.createPreapproval).toHaveBeenCalledWith(
      {
        reason: 'Lumina Premium anual (12 cobranças mensais)', external_reference: SUB, payer_email: 'aluna@exemplo.com', card_token_id: CARD.cardToken, back_url: 'https://app.exemplo.com/app/plano', status: 'authorized',
        auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: 29.9, currency_id: 'BRL' },
      },
      { 'X-Idempotency-Key': SUB, 'X-meli-session-id': 'aparelho.1' },
    );
    expect(subscription).toMatchObject({ status: 'PENDING', recurring: true, link: null, invoiceUrl: null, priceCents: 35880, autopay: { inApp: true, card: { brand: 'visa', last4: '4242' }, chargeCents: 2990, totalCharges: 12, paidCount: 0 } });
    expect(JSON.stringify(db.sub)).not.toContain(CARD.cardToken);
  });

  it('mensal: cobra o valor do mês; quem já tem Premium começa depois', async () => {
    const { billing, client } = setup(null, [], at(10));
    await billing.checkout(student, { cycle: 'MONTHLY', ...CARD }, NOW);
    expect(client.createPreapproval.mock.calls[0][0].auto_recurring).toMatchObject({ transaction_amount: 36.99, start_date: at(10).toISOString() });
  });

  it('cartão recusado: explica e não deixa pedido aberto', async () => {
    const { billing, client, db } = setup();
    client.createPreapproval.mockRejectedValue(new MercadoPagoError('x', 400, 'CC_VAL_433 Credit card validation has failed'));
    await expect(billing.checkout(student, { cycle: 'MONTHLY', ...CARD }, NOW)).rejects.toThrow('O cartão não foi aceito');
    expect(db.sub).toBeNull();
  });

  it('sem resposta do Mercado Pago: não deixa assinar de novo e liga a assinatura quando ela aparece', async () => {
    const { billing, client, mp, db } = setup();
    client.createPreapproval.mockRejectedValue(new MercadoPagoError('tempo esgotado'));
    await billing.checkout(student, { cycle: 'MONTHLY', ...CARD }, NOW);
    expect(db.sub).toMatchObject({ status: 'PENDING', providerSubscriptionId: null });
    await expect(billing.checkout(student, { cycle: 'MONTHLY', ...CARD }, NOW)).rejects.toThrow('confirmando a sua assinatura');
    expect(client.createPreapproval).toHaveBeenCalledTimes(1);
    mp.found = { id: REMOTE, status: 'authorized', external_reference: SUB };
    mp.charges = [charge(1, 0, 'approved', 36.99)];
    await billing.me('aluna-1', at(0.01));
    expect(db.sub).toMatchObject({ status: 'ACTIVE', providerSubscriptionId: REMOTE });
  });

  it('sem resposta e nada criado lá: depois de meia hora o pedido some', async () => {
    const { billing, client, db } = setup();
    client.createPreapproval.mockRejectedValue(new MercadoPagoError('fora do ar', 503));
    await billing.checkout(student, { cycle: 'MONTHLY', ...CARD }, NOW);
    await billing.me('aluna-1', at(1 / 24));
    expect(db.sub.status).toBe('CANCELED');
  });

  it('o aviso liga a assinatura; se o aluno já desistiu, encerra a de lá', async () => {
    const waiting = setup(row({ status: 'PENDING', providerSubscriptionId: null, providerPaymentId: null, currentPeriodEnd: null }), [charge(1, 0)]);
    await waiting.service.handleWebhook(signed('subscription_preapproval', REMOTE), {}, NOW);
    expect(waiting.db.sub).toMatchObject({ status: 'ACTIVE', providerSubscriptionId: REMOTE });
    const gone = setup(row({ status: 'CANCELED', providerSubscriptionId: null, providerPaymentId: null, currentPeriodEnd: null }));
    await gone.service.handleWebhook(signed('subscription_preapproval', REMOTE), {}, NOW);
    expect(gone.client.cancelPreapproval).toHaveBeenCalledWith(REMOTE);
  });

  it('dois cliques: o pedido que encontra outro desiste sem cobrar', async () => {
    const { billing, client, db } = setup();
    db.twin = 1;
    await expect(billing.checkout(student, { cycle: 'MONTHLY', ...CARD }, NOW)).rejects.toThrow('em andamento');
    expect(client.createPreapproval).not.toHaveBeenCalled();
    expect(db.sub).toBeNull();
  });
});

describe('Pix dentro do app', () => {
  const approved = { id: 555, status: 'approved', external_reference: SUB, transaction_amount: 358.8, currency_id: 'BRL', date_approved: NOW.toISOString(), payment_type_id: 'bank_transfer' };

  it.each([['YEARLY', 358.8, '12 meses'], ['MONTHLY', 36.99, '1 mês']] as const)('%s: gera um código com o valor inteiro, sem link fixo nem assinatura', async (cycle, amount, period) => {
    const { billing, client } = setup();
    const { subscription } = await billing.checkout(student, { cycle, billingType: 'PIX' }, NOW);
    expect(client.createPayment).toHaveBeenCalledWith(
      { transaction_amount: amount, description: `Lumina Premium: ${period}`, payment_method_id: 'pix', external_reference: SUB, date_of_expiration: at(1).toISOString().replace('Z', '+00:00'), payer: { email: 'aluna@exemplo.com' } },
      SUB,
    );
    expect(client.createPreapproval).not.toHaveBeenCalled();
    expect(subscription).toMatchObject({ status: 'PENDING', billingType: 'PIX', invoiceUrl: null, link: null, recurring: false, pix: { code: '000201-pix', qr: 'QR==', expiresAt: at(1).toISOString() } });
  });

  it('pago: libera o ano na consulta e apaga o código', async () => {
    const { billing, client, service, db } = setup();
    await billing.checkout(student, { cycle: 'YEARLY', billingType: 'PIX' }, NOW);
    client.findPayments.mockResolvedValue([approved]);
    await service.reconcile(db.sub, NOW, true);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', providerPaymentId: '555', billingType: 'bank_transfer', note: null });
    expect(db.sub.currentPeriodEnd.toISOString()).toBe('2027-12-31T15:00:00.000Z');
    expect(client.cancelPayment).not.toHaveBeenCalled();
  });

  it('pedir de novo devolve o mesmo código; vencido ou outro plano gera outro e encerra o antigo', async () => {
    const { billing, client } = setup();
    await billing.checkout(student, { cycle: 'YEARLY', billingType: 'PIX' }, NOW);
    await billing.checkout(student, { cycle: 'YEARLY', billingType: 'PIX' }, NOW);
    expect(client.createPayment).toHaveBeenCalledTimes(1);
    await billing.checkout(student, { cycle: 'YEARLY', billingType: 'PIX' }, at(2));
    expect(client.createPayment).toHaveBeenCalledTimes(2);
    expect(client.cancelPayment).toHaveBeenCalledWith('555');
    await billing.checkout(student, { cycle: 'MONTHLY', ...CARD }, at(2));
    expect(client.cancelPayment).toHaveBeenCalledTimes(2);
    expect(client.createPreapproval).toHaveBeenCalledTimes(1);
  });

  it('conta sem Pix: explica e não deixa pedido aberto', async () => {
    const { billing, client, db } = setup();
    client.createPayment.mockRejectedValue(new MercadoPagoError('x', 400, 'Collector user without key enabled for QR render'));
    await expect(billing.checkout(student, { cycle: 'YEARLY', billingType: 'PIX' }, NOW)).rejects.toThrow('O Pix não está disponível agora');
    expect(db.sub).toBeNull();
  });

  it('pedido antigo por link fixo dá lugar ao pagamento novo; o que está em conferência, não', async () => {
    const link = (note: string | null) => row({ status: 'PENDING', billingType: 'LINK', billingCycle: 'MONTHLY', priceCents: 3699, providerSubscriptionId: null, providerPaymentId: null, currentPeriodEnd: null, invoiceUrl: 'https://mpago.la/mensal', note });
    const { billing, db } = setup(link(null));
    await billing.checkout(student, { cycle: 'MONTHLY', ...CARD }, NOW);
    expect(db.sub).toMatchObject({ billingType: 'CARD', billingCycle: 'MONTHLY' });
    await expect(setup(link(JSON.stringify({ claimedAt: NOW.toISOString() }))).billing.checkout(student, { cycle: 'MONTHLY', billingType: 'PIX' }, NOW)).rejects.toThrow('em conferência');
  });

  it('anual pela página do Mercado Pago é do aluno, não o link fixo', async () => {
    const { billing } = setup();
    expect((await billing.checkout(student, { cycle: 'YEARLY' }, NOW)).subscription).toMatchObject({ invoiceUrl: 'https://mp.test/pagar', link: null });
  });
});

describe('anual em 12 cobranças', () => {
  it('cada cobrança de R$ 29,90 libera um mês', async () => {
    const { service, db, kinds } = setup(row({ status: 'PENDING', providerPaymentId: null, currentPeriodEnd: null }), [charge(1, 0)]);
    await service.syncDue(NOW);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', currentPeriodEnd: new Date('2027-02-03T15:00:00.000Z') });
    expect(cardDetails(db.sub)).toMatchObject({ paidCount: 1, nextChargeAt: at(30).toISOString() });
    expect(kinds()).toEqual(['payment_confirmed']);
  });

  it('cancelar desliga só a renovação: nada é encerrado no Mercado Pago', async () => {
    const { billing, client, db, kinds } = setup(row(), months(4));
    const result = await billing.cancel('aluna-1', NOW);
    expect(result).toMatchObject({ renewalOff: true, subscription: { status: 'ACTIVE', autopay: { renewalOff: true, paidCount: 4, totalCharges: 12 } } });
    expect(client.cancelPreapproval).not.toHaveBeenCalled();
    expect(db.sub.status).toBe('ACTIVE');
    expect(kinds()).toContain('annual_renewal_off');
  });

  it('com a renovação desligada, a 12ª cobrança encerra; o acesso pago continua', async () => {
    const { service, client, db } = setup(row({ providerPaymentId: '11' }, { paidCount: 11, renewalOffAt: NOW.toISOString(), endAfter: 12 }), months(12));
    client.cancelPreapproval.mockRejectedValueOnce(new MercadoPagoError('fora do ar'));
    await service.syncDue(NOW);
    expect(cardDetails(db.sub).endDue).toBe(true);
    expect(db.sub.status).toBe('ACTIVE');
    await service.syncDue(NOW);
    expect(client.cancelPreapproval).toHaveBeenCalledTimes(2);
    expect(db.sub).toMatchObject({ status: 'CANCELED', currentPeriodEnd: new Date('2027-02-03T15:00:00.000Z') });
  });

  it('sem desligar, avisa na 12ª e renova; desligar depois dela encerra na hora', async () => {
    const { billing, service, client, db, kinds } = setup(row({ providerPaymentId: '11', currentPeriodEnd: at(3) }, { paidCount: 11 }), months(12));
    await service.syncDue(NOW);
    expect(kinds()).toEqual(['subscription_renewed', 'annual_renewal_notice']);
    expect(client.cancelPreapproval).not.toHaveBeenCalled();
    await billing.cancel('aluna-1', NOW);
    expect(client.cancelPreapproval).toHaveBeenCalledWith(REMOTE);
    expect(db.sub.status).toBe('CANCELED');
    expect([0, 1, 12, 13, 24].map(endOfYearCharge)).toEqual([12, 12, 12, 24, 24]);
  });

  it('antes da primeira cobrança, cancelar encerra tudo', async () => {
    const { billing, client, db } = setup(row({ status: 'ACTIVE', providerPaymentId: null, currentPeriodEnd: null }));
    await billing.cancel('aluna-1', NOW);
    expect(client.cancelPreapproval).toHaveBeenCalled();
    expect(db.sub.status).toBe('CANCELED');
  });
});

describe('reembolso nos 7 primeiros dias', () => {
  it('devolve, encerra e corta o acesso', async () => {
    const { billing, client, db } = setup(row({}, { paidCount: 1, firstPaidAt: at(-3).toISOString() }), [charge(1, -3)]);
    expect(await billing.cancel('aluna-1', NOW, true)).toMatchObject({ refunded: true, subscription: { status: 'CANCELED' } });
    expect(client.refundPayment).toHaveBeenCalledWith('1', SUB);
    expect(client.cancelPreapproval).toHaveBeenCalled();
    expect(db.sub.currentPeriodEnd).toEqual(NOW);
  });

  it.each([
    ['passou o prazo', { paidCount: 1, firstPaidAt: at(-8).toISOString() }, [charge(1, -8)]],
    ['já houve outra cobrança', { paidCount: 1, firstPaidAt: at(-6).toISOString() }, [charge(1, -6), charge(2, 0)]],
  ])('não devolve quando %s', async (_name, details, charges) => {
    const { billing, client, db } = setup(row({ currentPeriodEnd: at(2) }, details), charges);
    await expect(billing.cancel('aluna-1', NOW, true)).rejects.toThrow('7 primeiros dias');
    expect(client.refundPayment).not.toHaveBeenCalled();
    expect(db.sub.status).toBe('ACTIVE');
  });

  it('se a devolução falhar, a assinatura continua e dá para tentar de novo', async () => {
    const { billing, client, db } = setup(row({}, { paidCount: 1, firstPaidAt: at(-3).toISOString() }), [charge(1, -3)]);
    client.refundPayment.mockRejectedValueOnce(new MercadoPagoError('fora do ar'));
    await expect(billing.cancel('aluna-1', NOW, true)).rejects.toThrow('fora do ar');
    expect(client.cancelPreapproval).not.toHaveBeenCalled();
    expect(db.sub.status).toBe('ACTIVE');
    await billing.cancel('aluna-1', NOW, true);
    expect(db.sub.status).toBe('CANCELED');
  });
});

describe('trocar o cartão e ver cobranças', () => {
  it('troca sem mexer no plano e retoma a assinatura parada', async () => {
    const { billing, client, mp, db } = setup(row({ status: 'PAST_DUE', currentPeriodEnd: at(-1) }, { refused: true }), [charge(1, -30), charge(2, 0, 'rejected')]);
    mp.status = 'paused';
    await billing.changeCard('aluna-1', { ...CARD, cardBrand: 'master', cardLast4: '1111' }, NOW);
    expect(client.updatePreapproval.mock.calls.map(([, input]) => input)).toEqual([{ card_token_id: CARD.cardToken }, { status: 'authorized' }]);
    expect(cardDetails(db.sub).card).toEqual({ brand: 'master', last4: '1111' });
  });

  it('cartão novo recusado mantém o antigo', async () => {
    const { billing, client, db } = setup(row());
    client.updatePreapproval.mockRejectedValue(new MercadoPagoError('x', 400, 'CC_VAL_433 Credit card validation has failed'));
    await expect(billing.changeCard('aluna-1', { ...CARD, cardLast4: '1111' }, NOW)).rejects.toThrow('não foi aceito');
    expect(cardDetails(db.sub).card?.last4).toBe('4242');
  });

  it('primeira cobrança recusada aparece para o aluno trocar o cartão', async () => {
    const { billing } = setup(row({ status: 'PENDING', providerPaymentId: null, currentPeriodEnd: null }), [charge(1, 0, 'rejected')]);
    expect((await billing.me('aluna-1', NOW)).billing).toMatchObject({ status: 'PENDING', autopay: { refused: true } });
  });

  it('lista as cobranças da mais nova para a mais antiga', async () => {
    const { billing } = setup(row(), [charge(1, -30), charge(2, 0, 'rejected')]);
    expect(await billing.payments('aluna-1')).toMatchObject([{ amountCents: 2990, status: 'REFUSED' }, { amountCents: 2990, status: 'PAID' }]);
  });
});
