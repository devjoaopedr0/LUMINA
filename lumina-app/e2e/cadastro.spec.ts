import type { Page } from '@playwright/test';
import { test, expect, makeUser, type ApiUserLike, type MockApi } from './mock-api';
import { newStudent } from './fixtures';

/** Cadastro em etapas: conta → e-mail → pagamento → escolhas. Aqui a API falsa guarda a etapa, como o servidor. */

const OFFER = {
  available: true,
  monthly: { priceCents: 2000 },
  yearly: { priceCents: 12000, maxInstallments: 12, installmentCents: 1000, savingsCents: 12000, savingsPercent: 50 },
  recommended: 'YEARLY',
};
const CHARGE = {
  id: 's1', tier: 'PREMIUM', status: 'PENDING', source: 'ASAAS', billingType: 'CREDIT_CARD', billingCycle: 'YEARLY', installmentCount: 12,
  invoiceUrl: 'https://asaas.e2e.test/i/1', priceCents: 12000, currentPeriodEnd: null, canceledAt: null, founderNumber: null,
};
const NEXT: Record<string, string | null> = { PLAN: 'COURSE', COURSE: 'TRACKS', TRACKS: 'UNIVERSITY', UNIVERSITY: null };

interface Server { open: string[]; user: ApiUserLike; paid: boolean; billing: object | null; offer: object }

/** Servidor de mentira com memória: a conta, a etapa e a cobrança. */
function signupServer(api: MockApi, over: Partial<ApiUserLike> = {}, offer: object = OFFER): Server {
  const state: Server = { open: ['STUDENT'], user: makeUser({ studyTracks: [], emailVerified: false, signupStep: 'PLAN', ...over }), paid: false, billing: null, offer };
  const update = (patch: object) => (state.user = { ...state.user, ...patch });
  newStudent(api);
  api
    .on('GET', '/public/signup-profiles', () => ({ profiles: state.open }))
    .on('GET', '/auth/me', () => state.user)
    .on('POST', '/auth/register', ({ body }) => {
      const signupStep = body.asInstitution ? 'INSTITUTION' : body.accountType === 'TEACHER' ? 'SUBJECTS' : 'PLAN';
      update({ firstName: body.firstName, email: body.email, accountType: body.accountType ?? 'STUDENT_INDEPENDENT', signupStep });
      return { accessToken: 'token-e2e', user: state.user };
    })
    .on('POST', '/auth/verify-email', () => update({ emailVerified: true }))
    .on('POST', '/auth/change-signup-email', ({ body }) => update({ email: body.email }))
    .on('PATCH', '/users/me/profile', ({ body }) => update(body as object))
    .on('GET', '/billing/me', () => ({
      tier: state.paid ? 'PREMIUM' : 'FREE', tierLabel: state.paid ? 'Premium' : 'Gratuito', source: state.paid ? 'ASAAS' : 'NONE', accessUntil: null, isStudent: true,
      access: null, billing: state.billing, usage: [], checkout: state.offer, renewal: null,
      founderCampaign: { open: false, slots: 0, taken: 0, remaining: 0, grantMonths: 0, endsAt: '2027-05-11T00:00:00.000Z' },
    }))
    .on('POST', '/billing/checkout', () => {
      state.billing = CHARGE;
      return { subscription: CHARGE };
    })
    .on('POST', '/billing/cancel', () => {
      state.billing = null;
      return { subscription: { ...CHARGE, status: 'CANCELED' } };
    })
    .on('POST', '/signup/advance', ({ body }) => {
      if (state.user.signupStep !== body.from) return state.user;
      if (body.from === 'PLAN' && !state.paid) return { status: 403, body: { message: 'Seu pagamento ainda não foi confirmado.' } };
      return update({ signupStep: NEXT[body.from] });
    })
    .on('POST', '/signup/subjects', ({ body }) => update({ signupStep: null, teacherSubjects: body.subjects, teacherSubject: body.subjects[0] }))
    .on('POST', '/signup/institution', () => update({ signupStep: null, accountType: 'DIRECTOR' }))
    .on('POST', '/signup/profile', ({ body }) => update(body.profile === 'TEACHER' ? { accountType: 'TEACHER', signupStep: 'SUBJECTS' } : { accountType: 'STUDENT_INDEPENDENT', signupStep: body.profile === 'STUDENT' ? 'PLAN' : 'INSTITUTION' }));
  return state;
}

const enter = (page: Page) => page.addInitScript(() => localStorage.setItem('lumina_access_token', 'token-e2e'));
const sent = (api: MockApi, path: string) => api.calls.filter((c) => c.method !== 'GET' && c.path === path).map((c) => c.body);
/** Capturas para o PR: rode com E2E_SHOTS=<pasta>. */
async function shot(page: Page, name: string) {
  if (!process.env.E2E_SHOTS) return;
  await page.screenshot({ path: `${process.env.E2E_SHOTS}/${test.info().project.name}-${name}.png`, fullPage: true });
}

async function fillAccount(page: Page, first: string, email: string) {
  await page.getByLabel('Nome', { exact: true }).fill(first);
  await page.getByLabel('Sobrenome').fill('Teste');
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Senha', { exact: true }).fill('SenhaForte123');
  await page.getByRole('checkbox', { name: /Li e concordo/ }).check();
}

test.describe('cadastro em etapas', () => {
  test('aluna: conta, e-mail, pagamento e escolhas, uma por tela', async ({ page, api }) => {
    const server = signupServer(api);
    await page.goto('/signup');
    await expect(page.getByText('Etapa 1 de 6')).toBeVisible();
    // Só aluno se inscreve: nenhum outro perfil na tela.
    await expect(page.getByText(/Sou professor|Sou instituição|trocar/)).toHaveCount(0);
    // Só dados da conta: nenhuma escolha aqui.
    await expect(page.getByText(/vestibulares você quer trilhar/)).toHaveCount(0);

    // Erro no próprio campo, com o foco no primeiro.
    await page.getByRole('button', { name: 'Criar conta e continuar' }).click();
    await expect(page.getByText('Digite seu nome.')).toBeVisible();
    await expect(page.getByLabel('Nome', { exact: true })).toBeFocused();
    await fillAccount(page, 'Marina', 'marina@e2e.test');
    await expect(page.getByLabel('Nome de usuário')).toHaveValue('marina.teste');
    await shot(page, '1-conta');
    await page.getByRole('button', { name: 'Criar conta e continuar' }).click();

    await expect(page).toHaveURL(/\/cadastro\/email$/);
    expect(sent(api, '/auth/register')).toEqual([{ firstName: 'Marina', lastName: 'Teste', username: 'marina.teste', email: 'marina@e2e.test', password: 'SenhaForte123', acceptTerms: true, accountType: 'STUDENT_INDEPENDENT' }]);
    await shot(page, '2-email');
    await page.getByLabel('Código de verificação').fill('123456');
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click();

    await expect(page).toHaveURL(/\/cadastro\/plano$/);
    await expect(page.getByText('Etapa 3 de 6')).toBeVisible();
    await shot(page, '3-plano');
    await page.getByLabel('CPF ou CNPJ de quem paga').fill('52998224725');
    await page.getByRole('button', { name: /Assinar anual/ }).click();

    // Pagamento pendente segura a etapa.
    await expect(page.getByRole('heading', { name: 'Aguardando o pagamento' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir para o pagamento' })).toHaveAttribute('href', CHARGE.invoiceUrl);
    await page.getByRole('button', { name: 'Já paguei, conferir agora' }).click();
    await expect(page.getByText(/o pagamento ainda não tinha sido confirmado/)).toBeVisible();
    await shot(page, '4-pagamento-pendente');
    await page.goto('/app');
    await expect(page).toHaveURL(/\/cadastro\/plano$/);
    await page.goto('/cadastro/universidade');
    await expect(page).toHaveURL(/\/cadastro\/plano$/);

    server.paid = true;
    await expect(page.getByRole('heading', { name: 'Qual curso você quer fazer?' })).toBeVisible({ timeout: 12_000 });
    await expect(page.getByRole('button', { name: 'Voltar' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Medicina', exact: true }).click();
    await shot(page, '5-curso');
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();

    await expect(page).toHaveURL(/\/cadastro\/vestibulares$/);
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await expect(page.getByText('Escolha pelo menos um vestibular.', { exact: false })).toBeVisible();
    await page.getByRole('checkbox', { name: /^Fuvest/ }).check();
    await page.getByRole('checkbox', { name: /Outro vestibular ou concurso/ }).check();
    await page.getByLabel(/Qual outro\?/).fill('ESA');
    await expect(page.getByText('Escolha pelo menos um vestibular.', { exact: false })).toHaveCount(0);
    await shot(page, '6-vestibulares');

    // Voltar reabre a escolha anterior preenchida, sem perder o lugar.
    await page.getByRole('button', { name: 'Voltar' }).click();
    await expect(page.getByLabel('Curso', { exact: true })).toHaveValue('Medicina');
    await page.getByLabel('Curso', { exact: true }).fill('Enfermagem');
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await page.getByRole('checkbox', { name: /^Fuvest/ }).check();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();

    await expect(page).toHaveURL(/\/cadastro\/universidade$/);
    await page.getByRole('button', { name: 'USP', exact: true }).click();
    await shot(page, '7-universidade');
    await page.getByRole('button', { name: 'Concluir' }).click();

    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByText('Marina').first()).toBeVisible();
    // Já respondeu no cadastro: o painel não pergunta de novo.
    await expect(page.getByRole('heading', { name: 'Escolha suas trilhas' })).toHaveCount(0);
    expect(server.user).toMatchObject({ signupStep: null, desiredCourse: 'Enfermagem', studyTracks: ['FUVEST'], targetUniversity: 'USP' });
  });

  test('quem saiu no meio entra de novo e cai na etapa em que parou', async ({ page, api }) => {
    const server = signupServer(api, { emailVerified: true, signupStep: 'TRACKS', desiredCourse: 'Direito' });
    api.on('POST', '/auth/login', () => ({ accessToken: 'token-e2e', user: server.user }));
    await page.goto('/login');
    await page.getByLabel('E-mail').fill('aluna@e2e.test');
    await page.getByLabel('Senha', { exact: true }).fill('senha-e2e');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page).toHaveURL(/\/cadastro\/vestibulares$/);
    await expect(page.getByText('Etapa 5 de 6')).toBeVisible();
  });

  test('curso e universidade podem ficar para depois', async ({ page, api }) => {
    const server = signupServer(api, { emailVerified: true, signupStep: 'COURSE' });
    await enter(page);
    await page.goto('/cadastro');
    await page.getByRole('button', { name: 'Ainda não decidi' }).click();
    await page.getByRole('checkbox', { name: /^ENEM/ }).check();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await page.getByRole('button', { name: 'Decidir depois' }).click();
    await expect(page).toHaveURL(/\/app$/);
    expect(sent(api, '/users/me/profile')).toEqual([{ studyTracks: ['ENEM'], studyTrackOther: null }]);
    expect(server.user.signupStep).toBeNull();
  });

  test('Google: conta nova entra no mesmo fluxo, sem o código do e-mail', async ({ page, api }) => {
    signupServer(api, { emailVerified: true, hasPassword: false });
    await page.goto('/oauth/callback#accessToken=token-e2e');
    await expect(page).toHaveURL(/\/cadastro\/plano$/);
    await expect(page.getByText('Etapa 2 de 5')).toBeVisible();
    await expect(page.getByText('Escolha o plano', { exact: true })).toBeVisible();
    await expect(page.getByText('Não é aluno?')).toHaveCount(0);
  });

  test('se outros perfis reabrirem, quem entrou pelo Google troca antes de pagar', async ({ page, api }) => {
    signupServer(api, { emailVerified: true, hasPassword: false }).open = ['STUDENT', 'TEACHER'];
    await enter(page);
    await page.goto('/cadastro');
    await expect(page.getByRole('button', { name: 'Sou instituição' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Sou professor' }).click();
    await expect(page).toHaveURL(/\/cadastro\/materias$/);
  });

  test('teste grátis: só aluno, sem perguntar o perfil', async ({ page, api }) => {
    signupServer(api);
    api.on('POST', '/trials', () => ({ ok: true }));
    await page.goto('/teste-gratis');
    await expect(page.getByText('Sou professor')).toHaveCount(0);
    await page.getByLabel('Nome', { exact: true }).fill('Marina');
    await page.getByLabel('Sobrenome').fill('Teste');
    await page.getByLabel('E-mail', { exact: true }).fill('marina@e2e.test');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Quero meu mês grátis' }).click();
    await expect(page.getByRole('heading', { name: 'Pedido recebido!' })).toBeVisible();
    expect(sent(api, '/trials')[0]).toMatchObject({ role: 'STUDENT' });
  });

  test('conta que já existia não refaz nada', async ({ page, api }) => {
    // Sem o campo (API antiga) e com o e-mail por confirmar: entra direto, como antes.
    signupServer(api, { signupStep: undefined, studyTracks: ['ENEM'] });
    await enter(page);
    await page.goto('/app');
    await expect(page.getByText('Marina').first()).toBeVisible();
    await expect(page).toHaveURL(/\/app$/);
    await page.goto('/cadastro/plano');
    await expect(page).toHaveURL(/\/app$/);
    await page.goto('/signup');
    await expect(page).toHaveURL(/\/app$/);
  });

  test('corrige o e-mail digitado errado', async ({ page, api }) => {
    signupServer(api, { email: 'errado@e2e.test' });
    await enter(page);
    await page.goto('/cadastro');
    await page.getByRole('button', { name: 'Digitei o e-mail errado' }).click();
    await page.getByLabel('E-mail correto').fill('certo@e2e.test');
    await page.getByRole('button', { name: 'Trocar e enviar novo código' }).click();
    await expect(page.getByText('Enviamos um código de 6 dígitos para certo@e2e.test.')).toBeVisible();
  });

  test('cobrança aberta: dá para escolher outro plano ou cancelar', async ({ page, api }) => {
    const server = signupServer(api, { emailVerified: true });
    server.billing = CHARGE;
    await enter(page);
    await page.goto('/cadastro');
    await page.getByRole('button', { name: 'Escolher outro plano' }).click();
    await page.getByRole('radio', { name: /Mensal/ }).check({ force: true });
    await page.getByLabel('CPF ou CNPJ de quem paga').fill('52998224725');
    await page.getByRole('button', { name: /Assinar mensal/ }).click();
    await expect(page.getByRole('heading', { name: 'Aguardando o pagamento' })).toBeVisible();
    expect(sent(api, '/billing/checkout')).toEqual([{ cpfCnpj: '529.982.247-25', cycle: 'MONTHLY', billingType: 'UNDEFINED' }]);
    await page.getByRole('button', { name: 'Cancelar cobrança' }).click();
    await expect(page.getByText('Escolha o plano', { exact: true })).toBeVisible();
  });

  test('link fixo do Mercado Pago: avisa que pagou e entra quando a equipe confirma', async ({ page, api }) => {
    const server = signupServer(api, { emailVerified: true }, { ...OFFER, provider: 'MERCADO_PAGO' });
    const charge = { ...CHARGE, source: 'MERCADO_PAGO', installmentCount: null, invoiceUrl: 'https://mercadopago.e2e.test/anual', link: { claimedAt: null as string | null, rejectedAt: null, refundRequestedAt: null } };
    server.billing = charge;
    api.on('POST', '/billing/link-payment', () => { charge.link.claimedAt = '2026-12-30T15:00:00.000Z'; return { subscription: charge }; });
    await enter(page);
    await page.goto('/cadastro');
    await expect(page.getByRole('link', { name: 'Ir para o pagamento' })).toHaveAttribute('href', 'https://mercadopago.e2e.test/anual');
    await page.getByLabel('Nome de quem pagou').fill('Maria Teste');
    await page.getByRole('button', { name: /Já paguei/ }).click();
    await expect(page.getByText(/Recebemos seu aviso de pagamento/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Escolher outro plano' })).toHaveCount(0);
    expect(sent(api, '/billing/link-payment')).toEqual([{ payerName: 'Maria Teste' }]);
    server.paid = true;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page).toHaveURL(/\/cadastro\/curso$/);
  });

  test('Mercado Pago: vai para o link do aluno, sem pedir CPF, e segue quando o pagamento é confirmado', async ({ page, api }) => {
    const server = signupServer(api, { emailVerified: true }, { ...OFFER, provider: 'MERCADO_PAGO' });
    const charge = { ...CHARGE, source: 'MERCADO_PAGO', installmentCount: null, invoiceUrl: 'https://mercadopago.e2e.test/checkout?pref_id=1' };
    api.on('POST', '/billing/checkout', () => {
      server.billing = charge;
      return { subscription: charge };
    });
    await page.route('https://mercadopago.e2e.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Pagamento de teste</h1>' }));
    await enter(page);
    await page.goto('/cadastro');
    await expect(page.getByLabel('CPF ou CNPJ de quem paga')).toHaveCount(0);
    await expect(page.getByText('em até 12x no cartão')).toBeVisible();
    await expect(page.getByText(/Asaas/)).toHaveCount(0);
    await shot(page, '9-mercado-pago');
    await page.getByRole('button', { name: /Assinar anual/ }).click();
    await expect(page.getByRole('heading', { name: 'Pagamento de teste' })).toBeVisible();
    expect(sent(api, '/billing/checkout')).toEqual([{ cycle: 'YEARLY' }]);

    // Voltar sem ter pago não libera nada.
    await page.goto('/app/plano?status=approved&payment_id=1');
    await expect(page).toHaveURL(/\/cadastro\/plano$/);
    await expect(page.getByText(/Assim que o Mercado Pago confirmar/)).toBeVisible();
    server.paid = true;
    await page.getByRole('button', { name: 'Já paguei, conferir agora' }).click();
    await expect(page).toHaveURL(/\/cadastro\/curso$/);
  });

  test('sem o Asaas configurado, avisa e não deixa passar', async ({ page, api }) => {
    signupServer(api, { emailVerified: true }, { available: false, monthly: null, yearly: null, recommended: null });
    await enter(page);
    await page.goto('/cadastro');
    await expect(page.getByRole('heading', { name: 'As assinaturas ainda não abriram' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Peça 1 mês grátis' })).toHaveAttribute('href', '/teste-gratis');
    await shot(page, '8-sem-assinatura');
    await page.goto('/app');
    await expect(page).toHaveURL(/\/cadastro\/plano$/);
  });

  test('convite da escola com licença libera sem pagar', async ({ page, api }) => {
    const server = signupServer(api, { emailVerified: true });
    api.on('GET', '/institutions/invites/pending', { id: 'i1', institutionName: 'Colégio Teste', roleName: 'Aluno' });
    api.on('POST', '/institutions/invites/accept', () => {
      server.paid = true;
      return {};
    });
    await enter(page);
    await page.goto('/cadastro');
    await page.getByRole('button', { name: 'Aceitar convite' }).click();
    await expect(page).toHaveURL(/\/cadastro\/curso$/);
  });

  test('professor, se reabrir: conta, e-mail e matérias, sem pagamento', async ({ page, api }) => {
    signupServer(api).open = ['STUDENT', 'TEACHER', 'INSTITUTION'];
    await page.goto('/signup');
    await page.getByRole('button', { name: /Sou professor/ }).click();
    await expect(page.getByText('Etapa 1 de 3')).toBeVisible();
    await fillAccount(page, 'Paulo', 'paulo@e2e.test');
    await page.getByRole('button', { name: 'Criar conta e continuar' }).click();
    await page.getByLabel('Código de verificação').fill('123456');
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
    await page.getByRole('checkbox', { name: 'Física' }).check();
    await page.getByRole('checkbox', { name: 'Matemática' }).check();
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page).toHaveURL(/\/app$/);
    expect(sent(api, '/signup/subjects')).toEqual([{ subjects: ['Física', 'Matemática'] }]);
    expect(api.calls.some((c) => c.path.startsWith('/billing'))).toBe(false);
  });

  test('instituição, se reabrir: os dados da escola vêm na última etapa', async ({ page, api }) => {
    signupServer(api).open = ['STUDENT', 'TEACHER', 'INSTITUTION'];
    await page.goto('/signup');
    await page.getByRole('button', { name: /Sou instituição/ }).click();
    await fillAccount(page, 'Rita', 'rita@e2e.test');
    await page.getByRole('button', { name: 'Criar conta e continuar' }).click();
    await page.getByLabel('Código de verificação').fill('123456');
    await page.getByRole('button', { name: 'Confirmar e-mail' }).click();
    await page.getByLabel('Nome da instituição').fill('Colégio Teste');
    await page.getByLabel('E-mail institucional').fill('contato@escola.test');
    await page.getByRole('button', { name: 'Concluir' }).click();
    await expect(page).toHaveURL(/\/app$/);
    expect(sent(api, '/auth/register')[0]).toMatchObject({ asInstitution: true });
    expect(sent(api, '/signup/institution')).toEqual([{ name: 'Colégio Teste', email: 'contato@escola.test' }]);
  });

  test('nenhuma etapa rola para o lado num celular estreito', async ({ page, api }) => {
    const server = signupServer(api, { emailVerified: true });
    await page.setViewportSize({ width: 320, height: 640 });
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.goto('/signup');
    await expect(page.getByRole('heading', { name: 'Crie sua conta' })).toBeVisible();
    await fits();
    await enter(page);
    for (const [step, title] of [['PLAN', 'Escolha seu plano'], ['COURSE', 'Qual curso você quer fazer?'], ['TRACKS', 'Escolha seus vestibulares'], ['UNIVERSITY', 'Onde você quer estudar?']]) {
      server.user = { ...server.user, signupStep: step };
      await page.goto('/cadastro');
      await expect(page.getByRole('heading', { name: title })).toBeVisible();
      if (step === 'PLAN') await expect(page.getByRole('button', { name: /Assinar/ })).toBeVisible();
      await fits();
    }
  });
});
