import assert from 'node:assert/strict';
import {
  PLAN_COMPARISON,
  addMonthsTo,
  billingStatusText,
  cardText,
  isValidCpfCnpj,
  chargeText,
  providerLabel,
  formatPrice,
  installmentText,
  maskCpfCnpj,
  planOriginText,
  usageRatio,
  usageText,
  type UsageSnapshot,
} from '../src/lib/plans.ts';

const usage = (over: Partial<UsageSnapshot>): UsageSnapshot => ({
  feature: 'LUMINIA_MESSAGE',
  window: 'day',
  limit: 10,
  used: 3,
  remaining: 7,
  period: '2026-11-11',
  resetsAt: '2026-11-12T03:00:00.000Z',
  ...over,
});

assert.equal(usageText(usage({})), '3 de 10 hoje');
assert.equal(usageText(usage({ window: 'month', limit: 2, used: 1 })), '1 de 2 neste mês');
assert.equal(usageText(usage({ window: 'month', limit: null, used: 5 })), '5 neste mês (sem limite)');
assert.equal(usageText(usage({ limit: 0, used: 0 })), 'Não incluso no seu plano');
assert.equal(usageRatio(usage({ used: 12 })), 1);
assert.equal(usageRatio(usage({ limit: null })), 0);

assert.equal(formatPrice(2990).replace(/\s/g, ' '), 'R$ 29,90');
assert.equal(formatPrice(null), '');

assert.equal(maskCpfCnpj('52998224725'), '529.982.247-25');
assert.equal(maskCpfCnpj('11222333000181'), '11.222.333/0001-81');
assert.equal(maskCpfCnpj('529.98'), '529.98');

const founder = planOriginText({
  tier: 'PREMIUM',
  source: 'FOUNDER',
  accessUntil: '2027-03-11T15:00:00.000Z',
  access: { founderNumber: 7 } as never,
});
assert.equal(founder, 'Você é fundador nº 7 da Lumina: Premium sem cobrança até 11/03/2027.');
assert.equal(planOriginText({ tier: 'FREE', source: 'NONE', accessUntil: null, access: null }), 'Você está no plano Gratuito.');

const pendingNoLink = { status: 'PENDING', invoiceUrl: null, currentPeriodEnd: null } as never;
assert.match(billingStatusText(pendingNoLink), /link da cobrança aparece/);

// A tabela cobre os recursos com limite e os dois cadernos.
assert.deepEqual(PLAN_COMPARISON.map((row) => row.key).sort(), ['ESSAY_CORRECTION', 'FLASHCARD_AI', 'FORMULAS', 'LUMINIA_MESSAGE', 'REPERTOIRES', 'SIMULATION']);

assert.equal(installmentText(29900, 12).replace(/\s/g, ' '), '12x de R$ 24,92 (R$ 299,00 no ano)');
assert.equal(installmentText(29900, 1).replace(/\s/g, ' '), 'R$ 299,00 à vista');
const yearlyActive = { status: 'ACTIVE', billingCycle: 'YEARLY', invoiceUrl: null, currentPeriodEnd: '2027-11-14T03:00:00.000Z' } as never;
assert.match(billingStatusText(yearlyActive), /Plano anual ativo até 14\/11\/2027\. Ele não renova sozinho/);

// Mercado Pago: pagamento por período, sem renovação nem promessa de valor de parcela.
const mp = { source: 'MERCADO_PAGO', status: 'ACTIVE', billingCycle: 'MONTHLY', priceCents: 2990, installmentCount: null, invoiceUrl: null, currentPeriodEnd: '2027-01-30T15:00:00.000Z' } as never;
assert.equal(chargeText(mp).replace(/\s/g, ' '), 'R$ 29,90 por 1 mês');
assert.match(billingStatusText(mp, new Date('2027-01-10T00:00:00.000Z')), /Plano mensal ativo até 30\/01\/2027\. Ele não renova sozinho/);
assert.equal(billingStatusText(mp, new Date('2027-02-10T00:00:00.000Z')), 'Plano mensal terminou em 30/01/2027.');
assert.equal(providerLabel('MERCADO_PAGO'), 'Mercado Pago');
assert.equal(providerLabel(undefined), 'Asaas');

// Cartão no app: anual em 12 cobranças, com renovação que dá para desligar.
const autopay = { inApp: true, card: { brand: 'visa', last4: '4242' }, chargeCents: 2990, nextChargeAt: null, paidCount: 4, totalCharges: 12, refused: false, renewalOff: false, refundUntil: null };
const yearlyCard = { ...(mp as object), billingCycle: 'YEARLY', priceCents: 35880, recurring: true, autopay } as never;
const inJanuary = new Date('2027-01-10T00:00:00.000Z');
assert.equal(chargeText(yearlyCard).replace(/\s/g, ' '), '12 cobranças de R$ 29,90 por ano (R$ 358,80)');
assert.match(billingStatusText(yearlyCard, inJanuary), /renova por mais um ano se você não desligar/);
assert.match(billingStatusText({ ...(yearlyCard as object), autopay: { ...autopay, renewalOff: true } } as never, inJanuary), /termina depois da última das 12 cobranças/);
assert.equal(cardText(autopay.card), 'Visa final 4242');
assert.equal(cardText(null), '');
assert.equal(addMonthsTo(new Date(2027, 0, 31), 1).getDate(), 28);
assert.equal(addMonthsTo(new Date(2026, 11, 31), 12).getFullYear(), 2027);
for (const valid of ['529.982.247-25', '11.222.333/0001-81']) assert.equal(isValidCpfCnpj(valid), true);
for (const invalid of ['529.982.247-24', '111.111.111-11', '11.222.333/0001-80', '123']) assert.equal(isValidCpfCnpj(invalid), false);

console.log('planos: ok');
