import { test, expect } from './mock-api';

const billing = {
  tier: 'FREE', tierLabel: 'Gratuito', source: 'FREE', accessUntil: null, isStudent: true, billing: null, renewal: null,
  usage: [{ feature: 'ESSAY_CORRECTION', used: 1, limit: 2, window: 'MONTH' }],
  founderCampaign: { open: false, remaining: 0, grantMonths: 4, endsAt: '2027-01-01' },
  checkout: { available: false, recommended: null, monthly: null, yearly: null },
};

test('perfil e plano ficam na mesma tela, e /app/plano leva à seção do plano', async ({ page, api }) => {
  await api.signIn();
  api.on('GET', '/billing/me', billing);
  await page.goto('/app/plano');
  await expect(page).toHaveURL(/\/app\/perfil#plano$/);
  await expect(page.getByRole('heading', { name: 'Perfil e plano', level: 1 })).toBeAttached();
  await expect(page.getByRole('heading', { name: 'Meu plano', level: 2 })).toBeInViewport();
  await expect(page.getByRole('heading', { name: 'Gratuito', exact: true })).toBeVisible();
  await expect(page.getByText('Dados pessoais e acadêmicos')).toBeAttached();
});

test('plano pelo Mercado Pago: aguardando e depois liberado', async ({ page, api }) => {
  await api.signIn();
  const charge = {
    id: 's1', tier: 'PREMIUM', status: 'PENDING', source: 'MERCADO_PAGO', billingType: null, billingCycle: 'MONTHLY', installmentCount: null,
    invoiceUrl: 'https://mercadopago.e2e.test/1', priceCents: 2990, currentPeriodEnd: null as string | null, canceledAt: null, founderNumber: null,
  };
  const checkout = { provider: 'MERCADO_PAGO', available: true, recommended: 'MONTHLY', monthly: { priceCents: 2990 }, yearly: null };
  let paid = false;
  api.on('GET', '/billing/me', () => (paid
    ? { ...billing, checkout, tier: 'PREMIUM', tierLabel: 'Premium', source: 'MERCADO_PAGO', accessUntil: '2099-01-30T15:00:00.000Z', billing: { ...charge, status: 'ACTIVE', invoiceUrl: null, currentPeriodEnd: '2099-01-30T15:00:00.000Z' } }
    : { ...billing, checkout, billing: charge }));
  await page.goto('/app/plano');
  await expect(page.getByText(/Plano mensal aguardando o pagamento/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pagar cobrança' })).toHaveAttribute('href', 'https://mercadopago.e2e.test/1');
  paid = true;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText(/Plano mensal ativo até 30\/01\/2099/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Pagar cobrança' })).toHaveCount(0);
});

test('mensal que renova: pede o e-mail do Mercado Pago e cancela pelo app', async ({ page, api }) => {
  await api.signIn();
  const checkout = { provider: 'MERCADO_PAGO', available: true, recommended: 'MONTHLY', monthly: { priceCents: 3699, recurring: true }, yearly: null };
  const active = {
    id: 's1', tier: 'PREMIUM', status: 'ACTIVE', source: 'MERCADO_PAGO', billingType: null, billingCycle: 'MONTHLY', installmentCount: null, invoiceUrl: null as string | null,
    priceCents: 3699, currentPeriodEnd: '2099-01-30T15:00:00.000Z', canceledAt: null as string | null, founderNumber: null, recurring: true, link: null,
  };
  let current: typeof active | null = null;
  api.on('GET', '/billing/me', () => (current
    ? { ...billing, checkout, tier: 'PREMIUM', tierLabel: 'Premium', source: 'MERCADO_PAGO', accessUntil: current.currentPeriodEnd, access: current, billing: current }
    : { ...billing, checkout }));
  await page.route('https://mercadopago.e2e.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Mercado Pago</h1>' }));
  api.on('POST', '/billing/checkout', () => ({ subscription: { ...active, status: 'PENDING', currentPeriodEnd: null, invoiceUrl: 'https://mercadopago.e2e.test/assinar' } }));
  api.on('POST', '/billing/cancel', () => {
    current = { ...active, status: 'CANCELED', canceledAt: '2098-12-30T15:00:00.000Z' };
    return { subscription: current };
  });

  await page.goto('/app/plano');
  await expect(page.getByText('Renova todo mês; cancele quando quiser')).toBeVisible();
  await page.getByLabel('E-mail da conta do Mercado Pago').fill('responsavel@exemplo.com');
  await page.getByRole('button', { name: /Assinar mensal: R\$\s36,99\/mês/ }).click();
  await expect(page.getByRole('heading', { name: 'Mercado Pago' })).toBeVisible();
  expect(api.calls.find((c) => c.path === '/billing/checkout')?.body).toEqual({ cycle: 'MONTHLY', payerEmail: 'responsavel@exemplo.com' });

  current = active;
  await page.goto('/app/plano');
  await expect(page.getByText(/Ele renova todo mês até você cancelar/)).toBeVisible();
  await expect(page.getByText(/não renova sozinho/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancelar assinatura' }).click();
  await expect(page.getByText(/não haverá novas cobranças. O que já foi pago continua valendo até 30\/01\/2099/)).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(page.getByText(/Plano mensal cancelado: não há novas cobranças/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancelar assinatura' })).toHaveCount(0);
});

test('a gestão vê só o perfil, sem plano', async ({ page, api }) => {
  await api.signIn({ accountType: 'DIRECTOR' });
  await page.goto('/app/perfil');
  await expect(page.getByRole('heading', { name: 'Meu perfil', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Meu plano' })).toHaveCount(0);
  expect(api.calls.some((c) => c.path === '/billing/me')).toBe(false);
});

test('provas anteriores por vestibular e ano, com o link certo do PDF', async ({ page, api }) => {
  await api.signIn();
  const base = { examId: 'e', status: 'PUBLISHED', hasAnswerKey: true, day: null, bookletName: null, bookletColor: null, totalPages: 32 };
  const uece = { ...base, id: 'u1', exam: { id: 'u', name: 'UECE' }, year: 2025, edition: '2025.1 · 1ª fase', pdfUrl: 'https://www.cev.uece.br/p.pdf', embeddedPdf: false, answerKeys: [{ label: 'Gabarito definitivo', url: 'https://www.cev.uece.br/g.pdf' }] };
  const unesp = { ...base, id: 'n1', exam: { id: 'n', name: 'UNESP' }, year: 2025, edition: '1ª fase', pdfUrl: 'https://www.curso-objetivo.br/p.pdf', embeddedPdf: false, answerKeys: [] };
  api.on('GET', '/exam-papers', [
    { ...base, id: 'e1', exam: { id: 'e', name: 'ENEM' }, year: 2026, edition: '1º dia · Caderno 1 · Azul', pdfUrl: 'https://download.inep.gov.br/p.pdf', embeddedPdf: true },
    uece,
    unesp,
  ]);
  api.on('GET', '/exam-papers/u1', uece);
  api.on('GET', '/exam-papers/u1/pages', []);
  api.on('GET', '/exam-papers/u1/questions', [{ id: 'l1', questionId: 'q1', number: 7, pageNumber: 3, boundsJson: null, area: null, subject: 'Biologia' }]);
  await page.goto('/app/provas-antigas');
  await expect(page.getByRole('button', { name: /ENEM 2026 · 1º dia/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /UECE 2025\.1/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'UNESP (1)' }).click();
  await expect(page.getByRole('link', { name: /Prova em PDF.*cópia em curso-objetivo\.br/ })).toHaveAttribute('href', 'https://www.curso-objetivo.br/p.pdf');
  await page.getByRole('button', { name: 'UECE (1)' }).click();
  await expect(page.getByRole('link', { name: /Prova em PDF/ })).toHaveAttribute('href', 'https://www.cev.uece.br/p.pdf');
  await expect(page.getByRole('link', { name: /Gabarito definitivo/ })).toHaveAttribute('href', 'https://www.cev.uece.br/g.pdf');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: /UECE 2025\.1 · 1ª fase/ }).click();
  await expect(page.getByRole('link', { name: /Gabarito definitivo/ })).toHaveAttribute('href', 'https://www.cev.uece.br/g.pdf');
  await expect(page.getByRole('link', { name: 'Abrir o PDF da prova' })).toHaveAttribute('href', 'https://www.cev.uece.br/p.pdf');
  await expect(page.getByRole('button', { name: 'Ver a prova aqui' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Resolver' })).toHaveAttribute('href', '/app/questoes?questionId=q1');
});

test('pagamento por link: o aluno paga, avisa e espera a conferência', async ({ page, api }) => {
  await api.signIn();
  const charge = {
    id: 's1', tier: 'PREMIUM', status: 'PENDING', source: 'MERCADO_PAGO', billingType: 'LINK', billingCycle: 'YEARLY', installmentCount: null,
    invoiceUrl: 'https://mercadopago.e2e.test/anual', priceCents: 35880, currentPeriodEnd: null, canceledAt: null, founderNumber: null,
    link: { claimedAt: null as string | null, rejectedAt: null, refundRequestedAt: null },
  };
  const checkout = { provider: 'MERCADO_PAGO', available: true, recommended: 'YEARLY', monthly: { priceCents: 3699 }, yearly: { priceCents: 35880, maxInstallments: 12, installmentCents: 2990, savingsCents: 8508, savingsPercent: 19 } };
  let open: typeof charge | null = null;
  api.on('GET', '/billing/me', () => ({ ...billing, checkout, billing: open }));
  api.on('POST', '/billing/checkout', () => { open = charge; return { subscription: charge }; });
  api.on('POST', '/billing/link-payment', () => { charge.link.claimedAt = '2026-12-30T15:00:00.000Z'; return { subscription: charge }; });
  await page.goto('/app/plano');
  await page.getByRole('button', { name: /Assinar anual/ }).click();
  await expect(page.getByRole('link', { name: 'Ir para o pagamento' })).toHaveAttribute('href', 'https://mercadopago.e2e.test/anual');
  await page.getByLabel('Nome de quem pagou').fill('Maria Teste');
  await page.getByLabel(/Número da operação/).fill('12 345-678');
  await page.getByRole('button', { name: /Já paguei/ }).click();
  await expect(page.getByText(/Recebemos seu aviso de pagamento/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Assinar/ })).toHaveCount(0);
  expect(api.calls.filter((c) => c.path === '/billing/link-payment').map((c) => c.body)).toEqual([{ payerName: 'Maria Teste', operation: '12345678' }]);
});

test('administração confere o pagamento por link e libera', async ({ page, api }) => {
  await api.signIn({ accountType: 'ADMIN' });
  const row = { id: 'p1', email: 'aluna@exemplo.com', name: 'Aluna Exemplo', cycle: 'MONTHLY', priceCents: 3699, createdAt: '2026-12-30T15:00:00.000Z', accessUntil: null as string | null, claimedAt: '2026-12-30T16:00:00.000Z', payerName: 'Maria Teste', operation: null as string | null, stage: 'REVIEW' };
  api.on('GET', '/billing/admin/link-payments', () => [row]);
  api.on('POST', '/billing/admin/link-payments/p1/confirm', () => { Object.assign(row, { stage: 'DONE', operation: '12345678', accessUntil: '2027-01-30T15:00:00.000Z' }); return { confirmed: true }; });
  await page.goto('/app/pagamentos');
  await expect(page.getByText(/pago por Maria Teste/)).toBeVisible();
  await page.getByLabel('Número da operação no Mercado Pago').fill('12345678');
  await page.getByRole('button', { name: 'Confirmar e liberar' }).click();
  await expect(page.getByRole('region', { name: 'Concluídos' }).getByText(/acesso até 30\/01\/2027/)).toBeVisible();
  await expect(page.getByText('Nenhum pagamento esperando conferência.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
