import { Prisma } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from './billing.service';
import { linkProgress, paymentLinkFromEnv, PaymentLinksService } from './payment-links.service';

const NOW = new Date('2026-12-30T15:00:00.000Z');
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const MONTHLY = 'https://mpago.la/mensal';
const YEARLY = 'https://link.mercadopago.com.br/anual';
const student = { id: 'aluna-1', email: 'aluna@exemplo.com', accountType: 'STUDENT_INDEPENDENT', profile: null } as any;

const row = (over: object = {}): any => ({
  id: 's1', userId: 'aluna-1', tier: 'PREMIUM', status: 'PENDING', source: 'MERCADO_PAGO', billingType: 'LINK', billingCycle: 'MONTHLY', priceCents: 3699, invoiceUrl: MONTHLY,
  providerPreferenceId: null, providerPaymentId: null, currentPeriodEnd: null, canceledAt: null, createdAt: NOW, updatedAt: NOW, installmentCount: null, founderNumber: null, note: null, ...over,
});

function setup(initial: any = row(), accessUntil: Date | null = null) {
  const db = { sub: initial };
  const matches = (where: any) => db.sub && (Array.isArray(where.status?.in) ? where.status.in.includes(db.sub.status) : !where.status || where.status === db.sub.status);
  const subscription = {
    findFirst: vi.fn(async ({ where }: any) => (matches(where) ? db.sub : null)),
    findUnique: vi.fn(async ({ where }: any) => (db.sub?.id === where.id ? db.sub : null)),
    findMany: vi.fn(async () => (db.sub ? [{ ...db.sub, user: { email: 'aluna@exemplo.com', profile: null } }] : [])),
    create: vi.fn(async ({ data }: any) => (db.sub = row({ note: null, ...data }))),
    update: vi.fn(async ({ data }: any) => (db.sub = { ...db.sub, ...data })),
    updateMany: vi.fn(async ({ data }: any) => {
      if (db.sub.providerPaymentId) return { count: 0 };
      db.sub = { ...db.sub, ...data };
      return { count: 1 };
    }),
    count: vi.fn(async () => 0),
  };
  const prisma = { subscription, user: { findUnique: vi.fn(async ({ where }: any) => ({ accountType: where.id === 'admin' ? 'ADMIN' : 'STUDENT_INDEPENDENT' })) } } as any;
  const enqueue = vi.fn(async (_input: any) => true);
  const entitlements = { resolve: vi.fn(async () => ({ tier: 'FREE', accessUntil, isStudent: true, subscription: null })) } as any;
  const links = new PaymentLinksService(prisma, entitlements, { enqueue } as any);
  const mercadoPago = { configured: vi.fn(() => false), start: vi.fn(), reconcile: vi.fn(async (sub: any) => sub), discard: vi.fn(async () => (db.sub = { ...db.sub, status: 'CANCELED', invoiceUrl: null })) } as any;
  const billing = new BillingService(prisma, entitlements, { usage: vi.fn(async () => []) } as any, { campaign: vi.fn() } as any, { enqueue } as any, mercadoPago, links);
  return { db, subscription, enqueue, links, billing, mercadoPago };
}

const KEYS = ['MERCADO_PAGO_MONTHLY_LINK', 'MERCADO_PAGO_YEARLY_LINK', 'PLAN_PREMIUM_MONTHLY_PRICE', 'PLAN_PREMIUM_YEARLY_PRICE', 'PAYMENT_PROVIDER'];
beforeEach(() => {
  process.env.MERCADO_PAGO_MONTHLY_LINK = MONTHLY;
  process.env.MERCADO_PAGO_YEARLY_LINK = YEARLY;
  process.env.PLAN_PREMIUM_MONTHLY_PRICE = '36.99';
  process.env.PLAN_PREMIUM_YEARLY_PRICE = '358.80';
});
afterEach(() => { for (const key of KEYS) delete process.env[key]; });

describe('link configurado', () => {
  it('só aceita endereço https do Mercado Pago', () => {
    const read = (link: string) => paymentLinkFromEnv('MONTHLY', { MERCADO_PAGO_MONTHLY_LINK: link });
    expect(read(MONTHLY)).toBe(MONTHLY);
    expect(read(` ${YEARLY} `)).toBe(YEARLY);
    for (const bad of ['', 'http://mpago.la/x', 'https://mpago.la.golpe.com/x', 'https://falsompago.la/x', 'https://mpago.la@golpe.com/x', 'javascript:alert(1)', 'texto']) expect(read(bad)).toBeNull();
  });

  it('oferece os planos sem token; plano sem link nem token fica de fora', async () => {
    const { billing } = setup(null);
    expect((await billing.me('aluna-1', NOW)).checkout).toMatchObject({ available: true, monthly: { priceCents: 3699 }, yearly: { priceCents: 35880, installmentCents: 2990 } });
    delete process.env.MERCADO_PAGO_YEARLY_LINK;
    expect((await billing.me('aluna-1', NOW)).checkout).toMatchObject({ available: true, yearly: null, recommended: 'MONTHLY' });
    await expect(billing.checkout(student, { cycle: 'YEARLY' }, NOW)).rejects.toThrow(/não está disponível/);
    delete process.env.MERCADO_PAGO_MONTHLY_LINK;
    expect((await billing.me('aluna-1', NOW)).checkout.available).toBe(false);
  });
});

describe('aluno', () => {
  it('assinar devolve o link do plano, sem liberar nem chamar a API', async () => {
    const { billing, mercadoPago } = setup(null);
    const { subscription } = await billing.checkout(student, { cycle: 'YEARLY' }, NOW);
    expect(subscription).toMatchObject({ status: 'PENDING', invoiceUrl: YEARLY, priceCents: 35880, currentPeriodEnd: null, link: { claimedAt: null } });
    expect(mercadoPago.start).not.toHaveBeenCalled();
  });

  it('avisar que pagou só entra na fila; repetir ou trocar de plano espera a conferência', async () => {
    const { billing, db } = setup();
    const { subscription } = await billing.claimLinkPayment('aluna-1', { payerName: ' Maria Teste ', operation: '123456789' });
    expect(subscription.status).toBe('PENDING');
    expect(db.sub.currentPeriodEnd).toBeNull();
    expect(linkProgress(db.sub)).toMatchObject({ payerName: 'Maria Teste', operation: '123456789' });
    await expect(billing.claimLinkPayment('aluna-1', { payerName: 'Maria Teste' })).rejects.toThrow(/já está em conferência/);
    await expect(billing.checkout(student, { cycle: 'YEARLY' }, NOW)).rejects.toThrow(/em conferência/);
  });

  it('sem cobrança em aberto não há o que avisar', async () => {
    await expect(setup(null).billing.claimLinkPayment('aluna-1', { payerName: 'Maria Teste' })).rejects.toThrow(/Escolha o plano/);
  });

  it('pede o reembolso até 7 dias depois da confirmação; o acesso só acaba quando o dinheiro volta', async () => {
    const active = (confirmedAt: Date) => row({ status: 'ACTIVE', providerPaymentId: '1', currentPeriodEnd: days(30), note: JSON.stringify({ confirmedAt }) });
    const { billing, links, db, enqueue } = setup(active(days(-6)));
    expect(await billing.cancel('aluna-1', NOW)).toMatchObject({ refundRequested: true, subscription: { status: 'ACTIVE' } });
    await expect(billing.cancel('aluna-1', NOW)).rejects.toThrow(/já foi recebido/);
    expect((await links.list('admin'))[0].stage).toBe('REFUND');
    await links.refunded('admin', 's1', NOW);
    expect(db.sub).toMatchObject({ status: 'CANCELED', currentPeriodEnd: NOW });
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ kind: 'payment_refunded' }));
    await expect(setup(active(days(-8))).billing.cancel('aluna-1', NOW)).rejects.toThrow(/7 primeiros dias/);
  });
});

describe('administração', () => {
  const claimed = (over: object = {}) => row({ note: JSON.stringify({ claimedAt: NOW, payerName: 'Maria' }), ...over });

  it('só o admin vê, confirma, recusa e encerra', async () => {
    const { links } = setup(claimed());
    for (const call of [links.list('aluna-1'), links.confirm('aluna-1', 's1', '123456'), links.reject('aluna-1', 's1'), links.refunded('aluna-1', 's1')]) await expect(call).rejects.toThrow(/Só a administração/);
  });

  it('confirmar libera o período do plano e avisa; dois cliques não dobram', async () => {
    const { links, db, enqueue } = setup(claimed({ billingCycle: 'YEARLY' }));
    const both = await Promise.allSettled([links.confirm('admin', 's1', '123456', NOW), links.confirm('admin', 's1', '123456', NOW)]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', providerPaymentId: '123456', invoiceUrl: null });
    expect(db.sub.currentPeriodEnd.toISOString()).toBe('2027-12-30T15:00:00.000Z');
    expect(enqueue.mock.calls.filter(([m]) => m.kind === 'payment_confirmed')).toHaveLength(1);
  });

  it('quem ainda tem acesso ganha o período a partir do fim dele', async () => {
    const { links, db } = setup(claimed(), new Date('2027-01-10T15:00:00.000Z'));
    await links.confirm('admin', 's1', '123456', NOW);
    expect(db.sub.currentPeriodEnd.toISOString()).toBe('2027-02-10T15:00:00.000Z');
  });

  it('a mesma operação não libera duas contas', async () => {
    const { links, subscription } = setup(claimed());
    subscription.updateMany.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('x', { code: 'P2002', clientVersion: '7' }));
    await expect(links.confirm('admin', 's1', '123456', NOW)).rejects.toThrow(/já liberou outra/);
  });

  it('não achou o pagamento: o aluno corrige e volta para a fila', async () => {
    const { links, billing, db } = setup(claimed());
    await links.reject('admin', 's1', NOW);
    expect(db.sub.status).toBe('PENDING');
    expect((await billing.me('aluna-1', NOW)).billing?.link?.rejectedAt).toBeTruthy();
    await billing.claimLinkPayment('aluna-1', { payerName: 'João Certo' });
    expect((await links.list('admin'))[0]).toMatchObject({ stage: 'REVIEW', payerName: 'João Certo' });
  });

  it('quem avisou e depois cancelou continua na fila: o dinheiro pode ter entrado', async () => {
    const { links, billing, db } = setup(claimed());
    await billing.cancel('aluna-1', NOW);
    expect((await links.list('admin'))[0].stage).toBe('REVIEW');
    await links.confirm('admin', 's1', '123456', NOW);
    expect(db.sub).toMatchObject({ status: 'ACTIVE', canceledAt: null });
  });

  it('não mexe em cobrança criada pela API', async () => {
    await expect(setup(row({ billingType: 'credit_card' })).links.confirm('admin', 's1', '123456', NOW)).rejects.toThrow(/não encontrado/);
  });
});
