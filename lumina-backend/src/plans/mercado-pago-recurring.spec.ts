import { createHmac } from 'node:crypto';
import { PlanTier } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from './billing.service';
import { MercadoPagoClient, MercadoPagoError } from './mercado-pago.client';
import { notifiedRecurring } from './mercado-pago-events';
import { MercadoPagoService } from './mercado-pago.service';

const NOW = new Date('2026-12-30T15:00:00.000Z');
const at = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const SUB = '11111111-1111-4111-8111-111111111111';
const REMOTE = '2c938084726fca480172750000000000';
const SECRET = 'segredo-de-teste';
const student = { id: 'aluna-1', email: 'aluna@exemplo.com', accountType: 'STUDENT_INDEPENDENT', profile: null } as any;

const row = (over: object = {}): any => ({
  id: SUB, userId: 'aluna-1', tier: 'PREMIUM', status: 'PENDING', source: 'MERCADO_PAGO', billingCycle: 'MONTHLY', priceCents: 3699, invoiceUrl: 'https://mp.test/assinar',
  providerSubscriptionId: REMOTE, providerPreferenceId: null, providerPaymentId: null, currentPeriodEnd: null, canceledAt: null, createdAt: NOW, billingType: null, installmentCount: null, founderNumber: null, note: null, ...over,
});
const charge = (id: number, days: number, status = 'approved', over: object = {}): any => ({
  id: id + 1000, preapproval_id: REMOTE, status: status === 'rejected' ? 'recycling' : 'processed', debit_date: at(days).toISOString(), transaction_amount: '36.99', currency_id: 'BRL', payment: { id, status }, ...over,
});

/** Uma assinatura no banco e a mesma no Mercado Pago. */
function setup(sub: any = row(), charges: any[] = [], remoteStatus = 'authorized', accessUntil: Date | null = null) {
  const db = { sub };
  const mp = { status: remoteStatus, charges, start: null as string | null };
  const matches = (where: any) => db.sub && Object.entries(where).every(([key, value]) => db.sub[key] === value);
  const subscription = {
    findFirst: vi.fn(async ({ where }: any) => (db.sub && (Array.isArray(where.status?.in) ? where.status.in.includes(db.sub.status) : where.status === db.sub.status) ? db.sub : null)),
    findUnique: vi.fn(async ({ where }: any) => (matches(where) ? db.sub : null)),
    findMany: vi.fn(async (_args: any) => (db.sub ? [db.sub] : [])),
    create: vi.fn(async ({ data }: any) => (db.sub = row({ invoiceUrl: null, providerSubscriptionId: null, ...data }))),
    update: vi.fn(async ({ data }: any) => (db.sub = { ...db.sub, ...data })),
    updateMany: vi.fn(async ({ where, data }: any) => {
      if (!matches(where)) return { count: 0 };
      db.sub = { ...db.sub, ...data };
      return { count: 1 };
    }),
    delete: vi.fn(async () => (db.sub = null)),
    count: vi.fn(async () => 0),
  };
  const client = {
    createPreapproval: vi.fn(async (_input: any) => ({ id: REMOTE, status: 'pending', init_point: 'https://mp.test/novo' }) as any),
    getPreapproval: vi.fn(async () => ({ id: REMOTE, status: mp.status, auto_recurring: { start_date: mp.start } })),
    cancelPreapproval: vi.fn(async () => { mp.status = 'cancelled'; }),
    findCharges: vi.fn(async (_filter: any) => mp.charges),
    getCharge: vi.fn(async () => mp.charges[0]),
    getPayment: vi.fn(async (id: string) => ({ id, status: 'approved', external_reference: null })),
  };
  const enqueue = vi.fn(async (_input: any) => true);
  const entitlements = { resolve: vi.fn(async () => ({ tier: PlanTier.FREE, accessUntil, isStudent: true })) } as any;
  const prisma = { subscription, paymentWebhookEvent: { upsert: vi.fn(async () => ({})) } } as any;
  const service = new MercadoPagoService(prisma, entitlements, { enqueue } as any);
  vi.spyOn(service as any, 'client').mockReturnValue(client);
  const billing = new BillingService(prisma, entitlements, { usage: vi.fn() } as any, { campaign: vi.fn() } as any, { enqueue } as any, service, {} as any);
  const kinds = () => enqueue.mock.calls.map(([email]) => email.kind);
  return { db, mp, client, service, billing, kinds, prisma };
}

function signed(type: string, id: string) {
  const v1 = createHmac('sha256', SECRET).update(`id:${id};request-id:r;ts:1;`).digest('hex');
  return { signature: `ts=1,v1=${v1}`, requestId: 'r', dataId: id, type };
}

beforeEach(() => {
  Object.assign(process.env, {
    MERCADO_PAGO_ACCESS_TOKEN: 'token-de-teste', MERCADO_PAGO_WEBHOOK_SECRET: SECRET, PLAN_PREMIUM_MONTHLY_PRICE: '36.99', PLAN_PREMIUM_YEARLY_PRICE: '358.80',
    MERCADO_PAGO_MONTHLY_LINK: 'https://mpago.la/mensal', MERCADO_PAGO_YEARLY_LINK: 'https://mpago.li/anual', FRONTEND_URL: 'https://app.exemplo.com',
  });
});
afterEach(() => {
  for (const key of ['MERCADO_PAGO_ACCESS_TOKEN', 'MERCADO_PAGO_WEBHOOK_SECRET', 'PLAN_PREMIUM_MONTHLY_PRICE', 'PLAN_PREMIUM_YEARLY_PRICE', 'MERCADO_PAGO_MONTHLY_LINK', 'MERCADO_PAGO_YEARLY_LINK', 'FRONTEND_URL']) delete process.env[key];
});

describe('assinar o mensal', () => {
  it('com token, cria a assinatura do aluno e ignora o link fixo', async () => {
    const { billing, client, db } = setup(null);
    const { subscription } = await billing.checkout(student, { cycle: 'MONTHLY', payerEmail: 'mae@exemplo.com' }, NOW);
    expect(subscription).toMatchObject({ status: 'PENDING', recurring: true, link: null, invoiceUrl: 'https://mp.test/novo', priceCents: 3699 });
    expect(client.createPreapproval).toHaveBeenCalledWith({
      reason: 'Lumina Premium mensal', external_reference: SUB, payer_email: 'mae@exemplo.com', back_url: 'https://app.exemplo.com/app/plano', status: 'pending',
      auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: 36.99, currency_id: 'BRL' },
    });
    // O e-mail de quem paga não fica no banco.
    expect(JSON.stringify(db.sub)).not.toContain('mae@');
  });

  it('sem outro e-mail, usa o do aluno; quem já tem Premium só paga quando ele acabar', async () => {
    const { billing, client } = setup(null, [], 'pending', at(10));
    await billing.checkout(student, { cycle: 'MONTHLY' }, NOW);
    expect(client.createPreapproval.mock.calls[0][0]).toMatchObject({ payer_email: 'aluna@exemplo.com', auto_recurring: { start_date: at(10).toISOString() } });
  });

  it('falha no Mercado Pago não deixa cobrança pela metade', async () => {
    const { billing, client, db } = setup(null);
    client.createPreapproval.mockResolvedValue({ id: REMOTE, status: 'pending', init_point: '' });
    await expect(billing.checkout(student, { cycle: 'MONTHLY' }, NOW)).rejects.toThrow('não devolveu a página');
    expect(client.cancelPreapproval).toHaveBeenCalledWith(REMOTE);
    expect(db.sub).toBeNull();
  });

  it('refazer o pedido encerra o anterior; com o cartão já cadastrado, espera', async () => {
    const open = setup(row(), [], 'pending');
    await open.billing.checkout(student, { cycle: 'MONTHLY', payerEmail: 'outro@exemplo.com' }, NOW);
    expect(open.client.cancelPreapproval).toHaveBeenCalledTimes(1);
    expect(open.client.createPreapproval).toHaveBeenCalledTimes(1);
    const carded = setup(row(), [], 'authorized');
    await expect(carded.billing.checkout(student, { cycle: 'MONTHLY' }, NOW)).rejects.toThrow('cartão já foi cadastrado');
    expect(carded.client.createPreapproval).not.toHaveBeenCalled();
  });

  it('a oferta diz se o mensal renova', async () => {
    expect((await setup(null).billing.me('aluna-1', NOW)).checkout.monthly).toEqual({ priceCents: 3699, recurring: true });
    delete process.env.MERCADO_PAGO_ACCESS_TOKEN;
    expect((await setup(null).billing.me('aluna-1', NOW)).checkout.monthly).toEqual({ priceCents: 3699, recurring: false });
  });
});

describe('cobranças do mês', () => {
  it('cartão cadastrado não libera; a primeira cobrança aprovada libera 1 mês e a folga', async () => {
    const { billing, mp, db, kinds } = setup();
    expect((await billing.me('aluna-1', NOW)).billing).toMatchObject({ status: 'PENDING', invoiceUrl: null });
    mp.charges = [charge(1, 0)];
    await billing.me('aluna-1', at(0.01));
    expect(db.sub).toMatchObject({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: new Date('2027-02-02T15:00:00.000Z') });
    expect(kinds()).toEqual(['payment_confirmed']);
  });

  it('renovação estende uma vez só, em qualquer ordem e com avisos repetidos', async () => {
    const { service, mp, db, kinds } = setup(row({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: at(3), invoiceUrl: null }), [charge(1, -30), charge(2, 0)]);
    await service.handleWebhook(signed('subscription_authorized_payment', '1002'), {}, NOW);
    const end = db.sub.currentPeriodEnd;
    expect(end).toEqual(new Date('2027-02-02T15:00:00.000Z'));
    mp.charges.reverse();
    await service.handleWebhook(signed('subscription_preapproval', REMOTE), {}, NOW);
    await service.handleWebhook(signed('payment', '2'), {}, NOW);
    expect(db.sub.currentPeriodEnd).toEqual(end);
    expect(kinds()).toEqual(['subscription_renewed']);
  });

  it.each([
    ['valor menor', charge(1, 0, 'approved', { transaction_amount: 1 })],
    ['outra moeda', charge(1, 0, 'approved', { currency_id: 'ARS' })],
    ['pendente', charge(1, 0, 'pending')],
    ['de outra assinatura', charge(1, 0, 'approved', { preapproval_id: 'x' })],
  ])('não libera: %s', async (_name, bad) => {
    const { service, db } = setup(row(), [bad]);
    await service.handleWebhook(signed('subscription_preapproval', REMOTE), {}, NOW);
    expect(db.sub).toMatchObject({ status: 'PENDING', currentPeriodEnd: null, providerPaymentId: null });
  });

  it('recusada: avisa e mantém o que já foi pago; aprovada depois, volta', async () => {
    const { service, mp, db, kinds } = setup(row({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: at(3), invoiceUrl: null }), [charge(1, -30), charge(2, 0, 'rejected')]);
    await service.syncDue(NOW);
    expect(db.sub).toMatchObject({ status: 'PAST_DUE', currentPeriodEnd: at(3) });
    expect(kinds()).toEqual(['payment_refused']);
    mp.charges[1] = charge(3, 0);
    await service.syncDue(NOW);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', providerPaymentId: '3' });
  });

  it('estorno do mês corta o acesso', async () => {
    const { service, db } = setup(row({ status: 'CANCELED', canceledAt: at(-1), providerPaymentId: '1', currentPeriodEnd: at(30) }), [charge(1, -2, 'refunded')], 'cancelled');
    await service.handleWebhook(signed('payment', '1'), {}, NOW);
    expect(db.sub).toMatchObject({ status: 'CANCELED', currentPeriodEnd: NOW });
  });

  it('resposta vazia do Mercado Pago não tira acesso pago', async () => {
    const { service, db } = setup(row({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: at(3) }), []);
    await service.syncDue(NOW);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', currentPeriodEnd: at(3) });
  });

  it('começo marcado para depois: fica contratada, sem dar acesso a mais', async () => {
    const { billing, mp, db } = setup();
    mp.start = at(10).toISOString();
    await billing.me('aluna-1', NOW);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', currentPeriodEnd: null });
  });

  it('longe do vencimento, abrir a tela não consulta o Mercado Pago', async () => {
    const { billing, client } = setup(row({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: at(20) }));
    await billing.me('aluna-1', NOW);
    expect(client.getPreapproval).not.toHaveBeenCalled();
  });
});

describe('cancelar pelo app', () => {
  const active = () => row({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: at(20), invoiceUrl: null });

  it('encerra a cobrança lá e mantém o que foi pago', async () => {
    const { billing, client, db, mp, kinds } = setup(active(), [charge(1, -10)]);
    const result = await billing.cancel('aluna-1', NOW);
    expect(client.cancelPreapproval).toHaveBeenCalledWith(REMOTE);
    expect(mp.status).toBe('cancelled');
    expect(result).toMatchObject({ subscription: { status: 'CANCELED', currentPeriodEnd: at(20).toISOString() } });
    expect(result).not.toHaveProperty('refunded');
    expect(kinds()).toEqual(['subscription_cancelled']);
    expect(db.sub.currentPeriodEnd).toEqual(at(20));
  });

  it('se o Mercado Pago não confirmar, não diz que cancelou', async () => {
    const { billing, client, db } = setup(active());
    client.cancelPreapproval.mockRejectedValue(new MercadoPagoError('fora do ar'));
    await expect(billing.cancel('aluna-1', NOW)).rejects.toThrow('fora do ar');
    expect(db.sub.status).toBe('ACTIVE');
  });

  it('já cancelada no Mercado Pago: só acerta aqui', async () => {
    const { billing, client, db } = setup(active(), [], 'cancelled');
    client.cancelPreapproval.mockRejectedValue(new MercadoPagoError('já cancelada', 400));
    await billing.cancel('aluna-1', NOW);
    expect(db.sub.status).toBe('CANCELED');
  });

  it('cobrança em atraso também pode ser cancelada; assinar de novo pede isso antes', async () => {
    const late = setup(row({ status: 'PAST_DUE', providerPaymentId: '1', currentPeriodEnd: at(-5), invoiceUrl: null }), [charge(2, -8, 'rejected')], 'paused');
    await expect(late.billing.checkout(student, { cycle: 'MONTHLY' }, NOW)).rejects.toThrow('não foi aprovada');
    await late.billing.cancel('aluna-1', NOW);
    expect(late.db.sub.status).toBe('CANCELED');
  });

  it('uma leitura antiga não desfaz o cancelamento', async () => {
    const { service, client, db } = setup(row({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: at(2) }), [charge(1, -29)]);
    client.findCharges.mockImplementation(async () => {
      db.sub = { ...db.sub, status: 'CANCELED', canceledAt: NOW };
      return [charge(1, -29)];
    });
    await service.syncDue(NOW);
    expect(db.sub.status).toBe('CANCELED');
  });
});

describe('avisos e cliente', () => {
  it('só segue avisos de assinatura com código válido', () => {
    expect(notifiedRecurring('subscription_preapproval', REMOTE)).toEqual({ kind: 'preapproval', id: REMOTE });
    expect(notifiedRecurring('subscription_authorized_payment', '12')).toEqual({ kind: 'charge', id: '12' });
    for (const [type, id] of [['subscription_preapproval', '../users/me'], ['subscription_authorized_payment', 'abc'], ['subscription_preapproval_plan', REMOTE], ['payment', '1']]) expect(notifiedRecurring(type, id)).toBeNull();
  });

  it('aviso de assinatura desconhecida não muda nada', async () => {
    const { service, db } = setup(row(), [charge(1, 0)]);
    expect(await service.handleWebhook(signed('subscription_preapproval', 'outraassinatura'), {}, NOW)).toEqual({ received: true });
    expect(db.sub.status).toBe('PENDING');
  });

  it('lê todas as páginas de cobranças e cancela com o valor exato da API', async () => {
    const fetchMock = vi.fn(async (url: string, _init: any) => {
      const offset = Number(new URL(url).searchParams.get('offset'));
      return new Response(JSON.stringify({ paging: { total: 17 }, results: Array.from({ length: offset ? 2 : 15 }, (_, i) => ({ id: offset + i })) }));
    });
    const client = new MercadoPagoClient('t', fetchMock as any);
    expect(await client.findCharges({ preapproval_id: REMOTE })).toHaveLength(17);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await client.cancelPreapproval(REMOTE);
    expect(fetchMock.mock.calls[2][0]).toBe(`https://api.mercadopago.com/preapproval/${REMOTE}`);
    expect(fetchMock.mock.calls[2][1]).toMatchObject({ method: 'PUT', body: '{"status":"cancelled"}' });
  });
});
