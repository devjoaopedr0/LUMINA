import { ValidationPipe } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TrialRequestDto, TrialsService } from './trials.module';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const validate = (body: object) => pipe.transform(body, { type: 'body', metatype: TrialRequestDto }) as Promise<TrialRequestDto>;
const student = { firstName: ' Marina ', lastName: 'Souza', email: ' Marina@Demo.Lumina.dev ', role: 'STUDENT', consent: true };
const pending = { id: 'r1', email: 'marina@demo.lumina.dev', firstName: 'Marina', lastName: 'Souza', role: 'STUDENT', subject: null, status: 'PENDING' };

function setup(opts: { admin?: boolean; existingUser?: boolean | { signupStep: string | null }; emailFails?: boolean; allowed?: boolean; request?: object | null } = {}) {
  const prisma = {
    user: {
      findUnique: vi.fn(async ({ select }: { select: Record<string, boolean> }) =>
        select.accountType ? { accountType: opts.admin === false ? 'TEACHER' : 'ADMIN' } : opts.existingUser ? { id: 'u0', signupStep: null, ...(typeof opts.existingUser === 'object' ? opts.existingUser : {}) } : null),
    },
    trialRequest: {
      findUnique: vi.fn(async () => (opts.request === undefined ? pending : opts.request)),
      upsert: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 1 })),
      update: vi.fn(async () => ({})),
      findMany: vi.fn(async () => []),
    },
  };
  const auth = {
    createTrialAccount: vi.fn(async () => ({
      user: { id: 'u1' },
      accessUrl: 'http://x/redefinir-senha?token=t',
      accessUntil: new Date('2027-01-03T00:00:00Z'),
      linkExpiresAt: new Date('2026-12-10T00:00:00Z'),
    })),
    grantTrialToSignup: vi.fn(async () => ({ accessUrl: 'http://x/login', accessUntil: new Date('2027-01-03T00:00:00Z') })),
  };
  const mailer = { sendTrialAccessEmail: vi.fn(async () => (opts.emailFails ? Promise.reject(new Error('disabled')) : undefined)) };
  const limits = { allow: vi.fn(async () => opts.allowed ?? true) };
  return { service: new TrialsService(prisma as never, limits as never, auth as never, mailer as never), prisma, auth, mailer };
}

describe('pedido de teste grátis', () => {
  it('valida aluno e exige matéria do professor', async () => {
    await expect(validate(student)).resolves.toMatchObject({ firstName: 'Marina', email: 'marina@demo.lumina.dev' });
    await expect(validate({ ...student, role: 'TEACHER' })).rejects.toThrow();
    await expect(validate({ ...student, role: 'TEACHER', subject: 'Matemática' })).resolves.toMatchObject({ subject: 'Matemática' });
    await expect(validate({ ...student, consent: false })).rejects.toThrow();
    await expect(validate({ ...student, role: 'ADMIN' })).rejects.toThrow();
  });

  it('guarda o pedido pendente e não reabre um já aprovado', async () => {
    const { service, prisma } = setup({ request: null });
    await service.request(await validate(student), 'ip');
    expect(prisma.trialRequest.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'marina@demo.lumina.dev' } }));
    const approved = setup({ request: { status: 'APPROVED' } });
    await expect(approved.service.request(await validate(student), 'ip')).resolves.toEqual({ ok: true });
    expect(approved.prisma.trialRequest.upsert).not.toHaveBeenCalled();
  });

  it('com o cadastro só para alunos, recusa pedido novo de professor', async () => {
    const teacher = await validate({ ...student, role: 'TEACHER', subject: 'Matemática' });
    vi.stubEnv('SIGNUP_OPEN_PROFILES', '');
    const closed = setup({ request: null });
    await expect(closed.service.request(teacher, 'ip')).rejects.toMatchObject({ status: 403 });
    expect(closed.prisma.trialRequest.upsert).not.toHaveBeenCalled();
    vi.stubEnv('SIGNUP_OPEN_PROFILES', 'TEACHER');
    await expect(setup({ request: null }).service.request(teacher, 'ip')).resolves.toEqual({ ok: true });
    vi.unstubAllEnvs();
  });

  it('ignora robôs e respeita o limite por IP', async () => {
    const bot = setup();
    await bot.service.request(await validate({ ...student, website: 'spam' }), 'ip');
    expect(bot.prisma.trialRequest.upsert).not.toHaveBeenCalled();
    await expect(setup({ allowed: false }).service.request(await validate(student), 'ip')).rejects.toMatchObject({ status: 429 });
  });

  it('aprovar cria a conta de 1 mês e manda o e-mail', async () => {
    const { service, auth, mailer } = setup();
    const result = await service.approve('admin', 'r1');
    expect(auth.createTrialAccount).toHaveBeenCalledWith(expect.objectContaining({ email: 'marina@demo.lumina.dev', accountType: 'STUDENT_INDEPENDENT', months: 1 }));
    expect(mailer.sendTrialAccessEmail).toHaveBeenCalled();
    expect(result).toMatchObject({ status: 'APPROVED', emailSent: true });
    expect(result.accessUrl).toBeUndefined();
  });

  it('sem e-mail, devolve o link só para a administração', async () => {
    const result = await setup({ emailFails: true }).service.approve('admin', 'r1');
    expect(result).toMatchObject({ emailSent: false, accessUrl: 'http://x/redefinir-senha?token=t' });
  });

  it('não aprova e-mail que já tem conta, nem sem ser admin', async () => {
    await expect(setup({ existingUser: true }).service.approve('admin', 'r1')).rejects.toMatchObject({ status: 409 });
    await expect(setup({ admin: false }).service.approve('u', 'r1')).rejects.toMatchObject({ status: 403 });
    await expect(setup({ admin: false }).service.list('u')).rejects.toMatchObject({ status: 403 });
  });

  it('quem parou no pagamento do cadastro recebe o teste na mesma conta', async () => {
    const { service, prisma, auth, mailer } = setup({ existingUser: { signupStep: 'PLAN' } });
    await expect(service.approve('admin', 'r1')).resolves.toMatchObject({ status: 'APPROVED', linkExpiresAt: null });
    expect(auth.grantTrialToSignup).toHaveBeenCalledWith('u0', 1);
    expect(auth.createTrialAccount).not.toHaveBeenCalled();
    expect(prisma.trialRequest.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { userId: 'u0' } });
    expect(mailer.sendTrialAccessEmail).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ existingAccount: true, accessUrl: 'http://x/login' }));
    // Cadastro já concluído continua recusado.
    await expect(setup({ existingUser: { signupStep: null } }).service.approve('admin', 'r1')).rejects.toMatchObject({ status: 409 });
  });

  it('se a conta não for criada, o pedido volta para a fila', async () => {
    const { service, prisma, auth } = setup();
    auth.createTrialAccount.mockRejectedValueOnce(new Error('banco'));
    await expect(service.approve('admin', 'r1')).rejects.toThrow('banco');
    expect(prisma.trialRequest.update).toHaveBeenCalledWith({ where: { id: 'r1' }, data: { status: 'PENDING', reviewedById: null, reviewedAt: null } });
  });
});
