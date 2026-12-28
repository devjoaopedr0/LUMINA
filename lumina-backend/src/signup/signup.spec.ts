import 'reflect-metadata';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthController } from '../auth/auth.controller';
import { blockedBySignup } from '../auth/guards/jwt-auth.guard';
import { InstitutionsController } from '../institutions/institutions.controller';
import { InstitutionsService } from '../institutions/institutions.service';
import { BillingController } from '../plans/plans.module';
import { PrivacyController } from '../privacy/privacy.module';
import { QuestionsController } from '../questions/questions.controller';
import { UsersController } from '../users/users.controller';
import { openSignupProfiles } from './open-profiles';
import { SignupController, SignupProfilesController, SignupService } from './signup.module';
import { initialSignupStep, nextStudentStep } from './signup-steps';

type Row = { id: string; accountType: string; emailVerified: boolean; signupStep: string | null; profile: { studyTracks: string[] } };

function setup(over: Partial<Row> = {}, opts: { tier?: string; isStudent?: boolean; charge?: boolean } = {}) {
  const row: Row = { id: 'u1', accountType: 'STUDENT_INDEPENDENT', emailVerified: true, signupStep: 'PLAN', profile: { studyTracks: [] }, ...over };
  const prisma = {
    user: {
      updateMany: vi.fn(async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
        if (where.signupStep !== row.signupStep) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
    },
    teacherProfile: { upsert: vi.fn(async () => ({})) },
    subscription: { findFirst: vi.fn(async () => (opts.charge ? { id: 's1' } : null)) },
    $transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb(prisma)),
  };
  const entitlements = { resolve: vi.fn(async () => ({ tier: opts.tier ?? 'FREE', isStudent: opts.isStudent ?? true })) };
  const service = new SignupService(prisma as never, entitlements as never, { findById: async () => ({ ...row }) } as never, { toPublicUser: (u: Row) => u } as never);
  return { service, prisma, row, user: () => ({ ...row }) as never };
}

describe('quem pode se inscrever', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('por padrão só aluno; a variável reabre os outros e nunca fecha para aluno', () => {
    vi.stubEnv('SIGNUP_OPEN_PROFILES', '');
    expect(new SignupProfilesController().profiles()).toEqual({ profiles: ['STUDENT'] });
    vi.stubEnv('SIGNUP_OPEN_PROFILES', 'teacher, ADMIN');
    expect(openSignupProfiles()).toEqual(['STUDENT', 'TEACHER']);
    vi.stubEnv('SIGNUP_OPEN_PROFILES', 'STUDENT,TEACHER,INSTITUTION');
    expect(openSignupProfiles()).toEqual(['STUDENT', 'TEACHER', 'INSTITUTION']);
  });

  it('fechado: não troca para professor nem instituição, mas volta para aluno', async () => {
    vi.stubEnv('SIGNUP_OPEN_PROFILES', '');
    const google = setup();
    for (const profile of ['TEACHER', 'INSTITUTION'] as const) {
      await expect(google.service.switchProfile(google.user(), profile)).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(google.row).toMatchObject({ accountType: 'STUDENT_INDEPENDENT', signupStep: 'PLAN' });
    const teacher = setup({ accountType: 'TEACHER', signupStep: 'SUBJECTS' });
    await teacher.service.switchProfile(teacher.user(), 'STUDENT');
    expect(teacher.row).toMatchObject({ accountType: 'STUDENT_INDEPENDENT', signupStep: 'PLAN' });
  });

  it('fechado: aluno não vira direção criando instituição; quem já é da equipe segue podendo', async () => {
    vi.stubEnv('SIGNUP_OPEN_PROFILES', '');
    const createInstitution = vi.fn(async () => ({}));
    const controller = new InstitutionsController({ createInstitution } as never);
    const dto = { name: 'Colégio', email: 'c@escola.com' };
    expect(() => controller.createInstitution({ id: 'u1', accountType: 'STUDENT_INDEPENDENT' } as never, dto)).toThrow(ForbiddenException);
    await controller.createInstitution({ id: 'u2', accountType: 'DIRECTOR' } as never, dto);
    expect(createInstitution).toHaveBeenCalledTimes(1);
  });
});

describe('etapas do cadastro', () => {
  // As etapas de professor e instituição continuam prontas para quando reabrirem.
  beforeEach(() => void vi.stubEnv('SIGNUP_OPEN_PROFILES', 'STUDENT,TEACHER,INSTITUTION'));
  afterEach(() => vi.unstubAllEnvs());

  it('ordem do aluno e etapa inicial de cada perfil', () => {
    expect([nextStudentStep('PLAN'), nextStudentStep('COURSE'), nextStudentStep('TRACKS'), nextStudentStep('UNIVERSITY')]).toEqual(['COURSE', 'TRACKS', 'UNIVERSITY', null]);
    const base = { accountType: 'STUDENT_INDEPENDENT', institution: false, asInstitution: false, teacherSubjects: 0 };
    expect(initialSignupStep(base)).toBe('PLAN');
    expect(initialSignupStep({ ...base, accountType: 'TEACHER' })).toBe('SUBJECTS');
    expect(initialSignupStep({ ...base, asInstitution: true })).toBe('INSTITUTION');
    expect(initialSignupStep({ ...base, institution: true })).toBeNull();
  });

  it('não sai do pagamento sem pagamento confirmado nem sem e-mail confirmado', async () => {
    const unpaid = setup();
    await expect(unpaid.service.advance(unpaid.user(), 'PLAN')).rejects.toBeInstanceOf(ForbiddenException);
    const unverified = setup({ emailVerified: false }, { tier: 'PREMIUM' });
    await expect(unverified.service.advance(unverified.user(), 'PLAN')).rejects.toBeInstanceOf(ForbiddenException);
    expect([unpaid.row.signupStep, unverified.row.signupStep]).toEqual(['PLAN', 'PLAN']);
  });

  it('com o Premium ativo, percorre as escolhas até concluir', async () => {
    const { service, row, user } = setup({}, { tier: 'PREMIUM' });
    await service.advance(user(), 'PLAN');
    expect(row.signupStep).toBe('COURSE');
    await service.advance(user(), 'COURSE');
    await expect(service.advance(user(), 'TRACKS')).rejects.toBeInstanceOf(BadRequestException);
    row.profile.studyTracks = ['ENEM'];
    await service.advance(user(), 'TRACKS');
    await service.advance(user(), 'UNIVERSITY');
    expect(row.signupStep).toBeNull();
  });

  it('repetir uma etapa já feita não pula, não volta e não mexe em conta concluída', async () => {
    const ahead = setup({ signupStep: 'TRACKS' });
    await ahead.service.advance(ahead.user(), 'COURSE');
    await ahead.service.advance(ahead.user(), 'UNIVERSITY');
    expect(ahead.row.signupStep).toBe('TRACKS');
    const done = setup({ signupStep: null });
    await expect(done.service.advance(done.user(), 'PLAN')).resolves.toMatchObject({ signupStep: null });
    expect(done.prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it('convite aceito como professor ou gestor pula as escolhas de aluno', async () => {
    const { service, row, user } = setup({ accountType: 'COORDINATOR' }, { tier: 'INSTITUTIONAL', isStudent: false });
    await service.advance(user(), 'PLAN');
    expect(row.signupStep).toBeNull();
  });

  it('professor conclui ao escolher as matérias, sem repetir', async () => {
    const { service, prisma, row, user } = setup({ accountType: 'TEACHER', signupStep: 'SUBJECTS' });
    await service.saveSubjects(user(), ['Física', 'Matemática', 'Física']);
    expect(prisma.teacherProfile.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { userId: 'u1', subject: 'Física', subjects: ['Física', 'Matemática'] } }));
    expect(row.signupStep).toBeNull();
    // Aluno na etapa de pagamento não vira professor por aqui.
    const student = setup();
    await expect(student.service.saveSubjects(student.user(), ['Física'])).rejects.toBeInstanceOf(ConflictException);
  });

  it('a instituição é criada uma vez, na mesma transação que conclui o cadastro', async () => {
    const create = vi.spyOn(InstitutionsService, 'createInTransaction').mockResolvedValue({} as never);
    const { service, row, user } = setup({ signupStep: 'INSTITUTION' });
    const stale = user();
    await service.saveInstitution(stale, { name: 'Colégio', email: 'c@escola.com' });
    await service.saveInstitution(stale, { name: 'Colégio', email: 'c@escola.com' });
    expect(create).toHaveBeenCalledTimes(1);
    expect(row.signupStep).toBeNull();
    create.mockRestore();
  });

  it('troca o tipo de conta antes do pagamento, mas não com cobrança aberta nem depois', async () => {
    const google = setup();
    await google.service.switchProfile(google.user(), 'TEACHER');
    expect(google.row).toMatchObject({ accountType: 'TEACHER', signupStep: 'SUBJECTS' });
    await google.service.switchProfile(google.user(), 'STUDENT');
    expect(google.row).toMatchObject({ accountType: 'STUDENT_INDEPENDENT', signupStep: 'PLAN' });

    const charged = setup({}, { charge: true });
    await expect(charged.service.switchProfile(charged.user(), 'TEACHER')).rejects.toBeInstanceOf(ConflictException);
    for (const signupStep of ['COURSE', null]) {
      const late = setup({ signupStep });
      await expect(late.service.switchProfile(late.user(), 'TEACHER')).rejects.toBeInstanceOf(ConflictException);
    }
  });
});

describe('rotas durante o cadastro', () => {
  const context = (controller: { prototype: object }, handler: string) =>
    ({ getClass: () => controller, getHandler: () => (controller.prototype as Record<string, unknown>)[handler] }) as never;
  const pending = { signupStep: 'PLAN' };

  it('libera conta, plano, privacidade e convite; bloqueia o resto do app', () => {
    for (const [controller, handler] of [[AuthController, 'me'], [UsersController, 'updateProfile'], [BillingController, 'checkout'], [PrivacyController, 'delete'], [SignupController, 'advance'], [InstitutionsController, 'acceptInvite']] as const) {
      expect(blockedBySignup(pending, context(controller, handler)), `${controller.name}.${handler}`).toBe(false);
    }
    expect(blockedBySignup(pending, context(QuestionsController, 'findAll'))).toBe(true);
    // Criar instituição por fora tornaria a conta DIRECTOR, sem pagar.
    expect(blockedBySignup(pending, context(InstitutionsController, 'createInstitution'))).toBe(true);
  });

  it('conta que já existia (sem etapa) passa em tudo', () => {
    for (const user of [{}, { signupStep: null }]) expect(blockedBySignup(user, context(QuestionsController, 'findAll'))).toBe(false);
  });
});
