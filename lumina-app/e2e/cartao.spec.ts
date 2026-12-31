import { test, expect } from './mock-api';
import type { Page } from '@playwright/test';

const usage = [{ feature: 'ESSAY_CORRECTION', used: 1, limit: 2, window: 'month', remaining: 1, period: '2026-12', resetsAt: '2027-01-01' }];
const me = {
  tier: 'FREE', tierLabel: 'Gratuito', source: 'NONE', accessUntil: null, isStudent: true, billing: null, access: null, renewal: null, usage,
  founderCampaign: { open: false, remaining: 0, grantMonths: 4, endsAt: '2027-01-01' },
  checkout: {
    provider: 'MERCADO_PAGO', available: true, recommended: 'YEARLY', monthly: { priceCents: 3699, recurring: true },
    yearly: { priceCents: 35880, maxInstallments: 12, installmentCents: 2990, savingsCents: 8508, savingsPercent: 19 },
    card: { publicKey: 'chave-publica-de-teste', yearlyChargeCents: 2990, yearlyCharges: 12 },
  },
};
const autopay = { inApp: true, card: { brand: 'visa', last4: '4242' }, chargeCents: 2990, nextChargeAt: '2099-01-27T15:00:00.000Z', paidCount: 4, totalCharges: 12, refused: false, renewalOff: false, refundUntil: null as string | null };
const yearly = {
  id: 's1', tier: 'PREMIUM', status: 'ACTIVE', source: 'MERCADO_PAGO', billingType: 'CARD', billingCycle: 'YEARLY', installmentCount: 12, invoiceUrl: null, priceCents: 35880,
  currentPeriodEnd: '2099-01-30T15:00:00.000Z', canceledAt: null, founderNumber: null, recurring: true, link: null, autopay,
};
const premium = (billing: object) => ({ ...me, tier: 'PREMIUM', tierLabel: 'Premium', source: 'MERCADO_PAGO', accessUntil: '2099-01-30T15:00:00.000Z', billing, access: billing });

/** SDK de mentira: campos comuns no lugar dos quadros do Mercado Pago. */
async function fakeSdk(page: Page) {
  await page.route('https://sdk.mercadopago.com/js/v2', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `
      window.MP_DEVICE_SESSION_ID = 'aparelho-1';
      window.MercadoPago = function (key) {
        window.__key = key;
        this.getPaymentMethods = async ({ bin }) => ({ results: [{ id: bin.startsWith('5') ? 'debmaster' : 'visa', payment_type_id: bin.startsWith('5') ? 'debit_card' : 'credit_card' }] });
        this.fields = {
          create: (type, { placeholder, style }) => {
            const input = document.createElement('input');
            input.placeholder = placeholder; input.dataset.mp = type;
            input.style.cssText = 'width:100%;border:0;outline:0;background:transparent;height:' + style.height + ';font-size:' + style.fontSize + ';color:' + style.color;
            const field = {
              mount: (id) => { document.getElementById(id).appendChild(input); return field; },
              unmount: () => input.remove(),
              on: (event, callback) => {
                if (event === 'focus' || event === 'blur') input.addEventListener(event, () => callback({ field: type }));
                if (event === 'binChange') input.addEventListener('input', () => callback({ field: type, bin: input.value.replace(/\\D/g, '').slice(0, 8) || null }));
              },
            };
            return field;
          },
          createCardToken: async (data) => {
            window.__holder = data;
            const number = document.querySelector('[data-mp=cardNumber]').value.replace(/\\D/g, '');
            if (number.length < 16) throw [{ field: 'cardNumber', message: 'invalid', cause: 'invalid_length' }];
            return { id: 'token-de-uso-unico', last_four_digits: number.slice(-4) };
          },
        };
      };`,
  }));
}

async function fillCard(page: Page, number = '4242 4242 4242 4242') {
  await page.getByPlaceholder('0000 0000 0000 0000').fill(number);
  await page.getByPlaceholder('MM/AA').fill('12/30');
  await page.getByPlaceholder('CVV').fill('123');
  await page.getByLabel('Nome no cartão').fill('MARIA TESTE');
  await page.getByLabel('CPF ou CNPJ do dono do cartão').fill('52998224725');
}

test('anual: mostra as 12 cobranças, exige o aceite e envia só o código do cartão', async ({ page, api }) => {
  await fakeSdk(page);
  await api.signIn();
  let billing: object | null = null;
  api.on('GET', '/billing/me', () => ({ ...me, billing }));
  api.on('POST', '/billing/checkout', () => {
    billing = { ...yearly, status: 'PENDING', currentPeriodEnd: null, autopay: { ...autopay, paidCount: 0, nextChargeAt: null } };
    return { subscription: billing };
  });
  await page.goto('/app/plano');
  await page.getByRole('button', { name: 'Continuar para o pagamento' }).click();
  const form = page.getByRole('form', { name: 'Finalizar pagamento' });
  await expect(form.getByText(/1ª de 12 cobranças de R\$\s29,90/).first()).toBeVisible();
  await expect(form.getByText(/R\$\s358,80 no total/)).toBeVisible();
  const pay = form.getByRole('button', { name: /Pagar R\$\s29,90 e assinar/ });
  await expect(pay).toBeDisabled();
  await form.getByRole('checkbox').check();

  await fillCard(page, '4242');
  await pay.click();
  await expect(form.getByText('Confira o número do cartão.')).toBeVisible();
  await fillCard(page, '5555 5555 5555 4444');
  await pay.click();
  await expect(form.getByText(/não é de crédito/)).toBeVisible();
  expect(api.calls.some((c) => c.path === '/billing/checkout')).toBe(false);

  await fillCard(page);
  await pay.click();
  await expect(page.getByRole('heading', { name: 'Cartão cadastrado' })).toBeVisible();
  await expect(page.getByText(/Plano anual contratado. O Premium é liberado assim que/)).toBeVisible();
  expect(api.calls.filter((c) => c.path === '/billing/checkout').map((c) => c.body)).toEqual([{ cycle: 'YEARLY', cardToken: 'token-de-uso-unico', cardBrand: 'visa', cardLast4: '4242', deviceId: 'aparelho-1' }]);
  billing = yearly;
  await expect(page.getByRole('heading', { name: 'Pagamento confirmado' })).toBeVisible({ timeout: 12_000 });
  await page.getByRole('link', { name: 'Ver meu plano' }).click();
  await expect(page.getByText('4 de 12')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continuar para o pagamento' })).toHaveCount(0);
});

test('pedido antigo por link não esconde o cartão: o mensal abre a mesma tela do anual', async ({ page, api }) => {
  await fakeSdk(page);
  await api.signIn();
  const old = { ...yearly, status: 'PENDING', billingType: 'LINK', billingCycle: 'MONTHLY', installmentCount: null, priceCents: 3699, invoiceUrl: 'https://mpago.la/teste', currentPeriodEnd: null, recurring: false, autopay: null, link: { claimedAt: null, rejectedAt: null, refundRequestedAt: null } };
  api.on('GET', '/billing/me', { ...me, billing: old });
  await page.goto('/app/plano');
  await expect(page.getByRole('link', { name: /Ir para o pagamento/ })).toBeHidden();
  await page.getByText(/Já pagou o plano mensal pelo link antigo/).click();
  await expect(page.getByRole('button', { name: 'Já paguei, enviar para conferência' })).toBeVisible();
  await page.getByText('Renova todo mês; cancele quando quiser').click();
  await page.getByRole('button', { name: 'Continuar para o pagamento' }).click();
  await expect(page).toHaveURL(/\/app\/assinar\?plano=mensal$/);
  for (const name of [/Cartão de crédito/, /^Pix/, /Conta do Mercado Pago/]) await expect(page.getByRole('radio', { name })).toBeVisible();
  await expect(page.getByPlaceholder('CVV')).toBeVisible();
  await expect(page.getByRole('button', { name: /Pagar R\$\s36,99 e assinar/ })).toBeEnabled();
  await expect(page.getByRole('button', { name: /Feedback|LuminIA/ })).toHaveCount(0);
});

for (const plan of [{ path: 'anual', cycle: 'YEARLY', price: /R\$\s358,80/, cents: 35880 }, { path: 'mensal', cycle: 'MONTHLY', price: /R\$\s36,99/, cents: 3699 }]) {
  test(`Pix no ${plan.path}: mostra o QR, copia o código e avança quando é pago`, async ({ page, api, context }) => {
    await fakeSdk(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await api.signIn();
    let billing: object | null = null;
    const order = { ...yearly, id: 'pix-1', status: 'PENDING', billingType: 'PIX', billingCycle: plan.cycle, installmentCount: null, priceCents: plan.cents, currentPeriodEnd: null, recurring: false, autopay: null, pix: { code: '00020126-codigo-pix-de-teste', qr: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', expiresAt: '2099-01-01T15:00:00.000Z' } };
    api.on('GET', '/billing/me', () => ({ ...me, billing }));
    api.on('POST', '/billing/checkout', () => { billing = order; return { subscription: order }; });
    await page.goto(`/app/assinar?plano=${plan.path}`);
    await page.getByRole('radio', { name: /^Pix/ }).check();
    await expect(page.getByText(/não renova sozinho/)).toBeVisible();
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await page.getByRole('button', { name: 'Gerar código Pix' }).click();
    await expect(page.getByRole('img', { name: 'QR Code do Pix' })).toBeVisible();
    await expect(page.getByText(plan.price)).toBeVisible();
    await page.getByRole('button', { name: 'Copiar código' }).click();
    await expect(page.getByRole('button', { name: 'Código copiado' })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('00020126-codigo-pix-de-teste');
    expect(api.calls.filter((c) => c.path === '/billing/checkout').map((c) => c.body)).toEqual([{ cycle: plan.cycle, billingType: 'PIX' }]);
    await page.getByRole('button', { name: 'Escolher outra forma de pagamento' }).click();
    await expect(page.getByRole('heading', { name: 'Finalizar pagamento' })).toBeVisible();
    billing = { ...order, status: 'ACTIVE', pix: null, currentPeriodEnd: '2099-01-30T15:00:00.000Z' };
    await expect(page.getByRole('heading', { name: 'Pagamento confirmado' })).toBeVisible({ timeout: 12_000 });
  });
}

test('mensal: cartão recusado explica; a conta do Mercado Pago é a segunda opção', async ({ page, api }) => {
  await fakeSdk(page);
  await api.signIn();
  api.on('GET', '/billing/me', me);
  api.on('POST', '/billing/checkout', () => ({ status: 400, body: { message: 'O cartão não foi aceito. Confira os dados ou use outro cartão de crédito.' } }));
  await page.goto('/app/plano');
  await page.getByText('Renova todo mês; cancele quando quiser').click();
  await page.getByRole('button', { name: 'Continuar para o pagamento' }).click();
  await fillCard(page);
  await page.getByRole('button', { name: /Pagar R\$\s36,99 e assinar/ }).click();
  await expect(page.getByText(/O cartão não foi aceito/)).toBeVisible();
  await page.getByText('Conta do Mercado Pago', { exact: true }).click();
  await expect(page.getByPlaceholder('CVV')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ir para o Mercado Pago' })).toBeVisible();
  await page.getByRole('button', { name: 'Alterar plano' }).click();
  await expect(page.getByText('Escolha o plano')).toBeVisible();
});

test('anual em andamento: desliga a renovação, troca o cartão e vê os pagamentos', async ({ page, api }) => {
  await fakeSdk(page);
  await api.signIn();
  let current = yearly;
  api.on('GET', '/billing/me', () => premium(current));
  api.on('GET', '/billing/payments', [{ id: '1', date: '2098-12-27T15:00:00.000Z', amountCents: 2990, status: 'PAID' }]);
  api.on('POST', '/billing/card', () => { current = { ...current, autopay: { ...current.autopay, card: { brand: 'visa', last4: '1111' } } }; return { subscription: current }; });
  api.on('POST', '/billing/cancel', () => { current = { ...current, autopay: { ...current.autopay, renewalOff: true } }; return { subscription: current, renewalOff: true }; });
  await page.goto('/app/plano');
  await expect(page.getByText('4 de 12')).toBeVisible();
  await expect(page.getByText('Visa final 4242')).toBeVisible();
  await page.getByRole('button', { name: 'Ver pagamentos' }).click();
  await expect(page.getByRole('cell', { name: 'Pago' })).toBeVisible();

  await page.getByRole('button', { name: 'Trocar cartão' }).click();
  await fillCard(page, '4111 1111 1111 1111');
  await page.getByRole('button', { name: 'Salvar cartão' }).click();
  await expect(page.getByText('Visa final 1111')).toBeVisible();

  await page.getByRole('button', { name: 'Desligar a renovação' }).click();
  await expect(page.getByText(/as que faltam continuam e o plano termina depois da última/)).toBeVisible();
  await expect(page.getByRole('button', { name: /dinheiro de volta/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Desligar a renovação' }).click();
  await expect(page.getByText(/com a renovação desligada/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desligar a renovação' })).toHaveCount(0);
  expect(api.calls.find((c) => c.path === '/billing/cancel')?.body ?? null).toBeNull();
});

test('nos 7 primeiros dias dá para receber o dinheiro de volta', async ({ page, api }) => {
  await api.signIn();
  api.on('GET', '/billing/me', () => premium({ ...yearly, autopay: { ...autopay, paidCount: 1, refundUntil: '2099-01-05T15:00:00.000Z' } }));
  api.on('POST', '/billing/cancel', { subscription: yearly, refunded: true });
  await page.goto('/app/plano');
  await page.getByRole('button', { name: 'Cancelar assinatura' }).click();
  await page.getByRole('button', { name: 'Desistir e receber o dinheiro de volta' }).click();
  await expect(page.getByText(/reembolso pedido/)).toBeVisible();
  expect(api.calls.find((c) => c.path === '/billing/cancel')?.body).toEqual({ refund: true });
});

test('cartão recusado na primeira cobrança: pede outro', async ({ page, api }) => {
  await fakeSdk(page);
  await api.signIn();
  api.on('GET', '/billing/me', () => ({ ...me, billing: { ...yearly, status: 'PENDING', currentPeriodEnd: null, autopay: { ...autopay, paidCount: 0, refused: true } } }));
  await page.goto('/app/plano');
  await expect(page.getByText(/O cartão foi recusado na última cobrança/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Trocar cartão' })).toBeVisible();
});
