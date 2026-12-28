import { INestApplication, ValidationPipe } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFakePrisma } from './fake-prisma';

// Sobe a aplicação NestJS real end-to-end (guards, pipes, filtro global,
// controllers) trocando só o PrismaService por um fake em memória — testa
// os endpoints de verdade via HTTP (supertest), sem exigir um Postgres.
describe('Auth (e2e)', () => {
  const fakePrisma: any = createFakePrisma();
  let app: INestApplication;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret-para-os-testes-e2e-000000';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-para-os-testes-e2e';
    process.env.JWT_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = '7d';
    process.env.CORS_ORIGIN = 'http://localhost:5174';
    process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/unused-fake-db';
    process.env.PORT = '3999';
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    process.env.GOOGLE_CALLBACK_URL = 'http://localhost:3999/auth/google/callback';
    process.env.FRONTEND_URL = 'http://localhost:5174';

    // Import dinâmico DEPOIS de setar as envs: um `import` estático no topo
    // do arquivo seria avaliado antes deste beforeAll rodar (hoisting),
    // fazendo o ConfigModule.forRoot({ validate }) falhar por env ausente.
    const { AppModule } = await import('../src/app.module');
    const { PrismaService } = await import('../src/database/prisma.service');
    const { MailerService } = await import('../src/mailer/mailer.service');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(fakePrisma)
      // Sem mock, o register dispararia e-mail real (Resend) — o .env local
      // tem RESEND_API_KEY e o ConfigService prioriza o .env sobre o
      // process.env. Manter os testes e2e livres de rede externa.
      .overrideProvider(MailerService)
      .useValue({
        sendPasswordResetEmail: async () => undefined,
        sendVerificationCodeEmail: async () => undefined,
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const registerPayload = {
    firstName: 'Maria',
    lastName: 'Silva',
    username: 'maria.silva',
    email: 'maria@exemplo.com',
    password: 'SenhaForte123',
    acceptTerms: true,
  };

  it('POST /auth/register cria a conta e nunca retorna password_hash', async () => {
    const res = await request(app.getHttpServer()).post('/auth/register').send(registerPayload);

    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
    expect(res.body.user.email).toBe(registerPayload.email);
    expect(res.body.user.accountType).toBe('STUDENT_INDEPENDENT');
    expect(res.body.user.username).toBe(registerPayload.username);
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.user.password).toBeUndefined();
  });

  it('POST /auth/register com e-mail duplicado retorna 409', async () => {
    const res = await request(app.getHttpServer()).post('/auth/register').send(registerPayload);
    expect(res.status).toBe(409);
  });

  it('por enquanto só aluno se inscreve: a API recusa os outros perfis (403)', async () => {
    process.env.SIGNUP_OPEN_PROFILES = '';
    const listed = await request(app.getHttpServer()).get('/public/signup-profiles');
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual({ profiles: ['STUDENT'] });
    for (const over of [{ accountType: 'TEACHER', teacherSubject: 'Matemática' }, { asInstitution: true }, { institution: { name: 'Escola', email: 'fechada@exemplo.com' } }]) {
      const res = await request(app.getHttpServer()).post('/auth/register').send({ ...registerPayload, username: 'perfil.fechado', email: 'perfil.fechado@exemplo.com', ...over });
      expect(res.status).toBe(403);
      expect(res.body.message).toBe('Por enquanto, só alunos podem se inscrever na Lumina.');
    }
    // Os testes seguintes cobrem os outros perfis, prontos para quando reabrirem.
    process.env.SIGNUP_OPEN_PROFILES = 'STUDENT,TEACHER,INSTITUTION';
  });

  it('POST /auth/register com dados institucionais cria a conta do responsável como DIRECTOR e a instituição', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        firstName: 'Paulo',
        lastName: 'Diretor',
        username: 'paulo.diretor',
        email: 'diretor.instituicao@exemplo.com',
        password: 'SenhaForte123',
        acceptTerms: true,
        institution: { name: 'Instituto Exemplo', email: 'instituto.exemplo@contato.com' },
      });

    expect(res.status).toBe(201);
    expect(res.body.user.accountType).toBe('DIRECTOR');
  });

  it('POST /auth/register rejeita cadastro institucional combinado com accountType (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        ...registerPayload,
        username: 'responsavel.invalido',
        email: 'responsavel.invalido@exemplo.com',
        accountType: 'STUDENT_INDEPENDENT',
        institution: { name: 'Escola', email: 'escola@exemplo.com' },
      });
    expect(res.status).toBe(400);
  });

  it('POST /auth/register rejeita payload com e-mail malformado (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ ...registerPayload, email: 'nao-e-um-email', username: 'outro.username' });
    expect(res.status).toBe(400);
  });

  it('POST /auth/register rejeita campos não declarados no DTO (400)', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ ...registerPayload, username: 'campo.extra', isAdmin: true });
    expect(res.status).toBe(400);
  });

  it('POST /auth/login autentica com credenciais corretas', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerPayload.email, password: registerPayload.password });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeDefined();
  });

  it('POST /auth/login com senha errada retorna 401', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerPayload.email, password: 'senha-errada' });
    expect(res.status).toBe(401);
  });

  it('GET /auth/me sem token retorna 401', async () => {
    const res = await request(app.getHttpServer()).get('/auth/me');
    expect(res.status).toBe(401);
  });

  it('GET /auth/me com token válido retorna o usuário autenticado', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerPayload.email, password: registerPayload.password });

    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.email).toBe(registerPayload.email);
    expect(res.body.hasPassword).toBe(true);
  });

  it('PATCH /users/me/profile atualiza e normaliza o perfil autenticado', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerPayload.email, password: registerPayload.password });

    const res = await request(app.getHttpServer())
      .patch('/users/me/profile')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({
        firstName: '  Mariana  ',
        lastName: 'Oliveira',
        username: 'Mariana.Oliveira',
        phone: '+55 (11) 99999-9999',
        birthDate: '2004-05-12',
        bio: '  Estudante focada no ENEM.  ',
        educationLevel: 'ENSINO_MEDIO',
        schoolYear: 3,
        schoolName: '  Escola Exemplo  ',
        desiredCourse: '  Medicina  ',
        targetUniversity: '  UFC  ',
        preferredStudyPeriod: 'NOITE',
        studySessionMinutes: 50,
        weeklyStudyDays: 5,
      });

    expect(res.status).toBe(200);
    expect(res.body.firstName).toBe('Mariana');
    expect(res.body.username).toBe('mariana.oliveira');
    expect(res.body.birthDate).toContain('2004-05-12');
    expect(res.body.bio).toBe('Estudante focada no ENEM.');
    expect(res.body.educationLevel).toBe('ENSINO_MEDIO');
    expect(res.body.schoolYear).toBe(3);
    expect(res.body.schoolName).toBe('Escola Exemplo');
    expect(res.body.desiredCourse).toBe('Medicina');
    expect(res.body.targetUniversity).toBe('UFC');
    expect(res.body.preferredStudyPeriod).toBe('NOITE');
    expect(res.body.studySessionMinutes).toBe(50);
    expect(res.body.weeklyStudyDays).toBe(5);
    const me = await request(app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(me.body.schoolName).toBe('Escola Exemplo');
    expect(me.body.desiredCourse).toBe('Medicina');
    expect(res.body.passwordHash).toBeUndefined();
  });

  it('PATCH /users/me/profile rejeita campos desconhecidos e URL inválida', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerPayload.email, password: registerPayload.password });

    const invalidUrl = await request(app.getHttpServer())
      .patch('/users/me/profile')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ avatarUrl: 'arquivo-local.png' });
    expect(invalidUrl.status).toBe(400);

    const extraField = await request(app.getHttpServer())
      .patch('/users/me/profile')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ isAdmin: true });
    expect(extraField.status).toBe(400);

    const invalidAcademic = await request(app.getHttpServer())
      .patch('/users/me/profile')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ educationLevel: 'DOUTORADO', schoolYear: 10 });
    expect(invalidAcademic.status).toBe(400);
    const invalidPreferences = await request(app.getHttpServer()).patch('/users/me/profile').set('Authorization', `Bearer ${login.body.accessToken}`).send({ preferredStudyPeriod: 'MADRUGADA', studySessionMinutes: 5, weeklyStudyDays: 8 });
    expect(invalidPreferences.status).toBe(400);
  });

  it('GET /auth/me com token inválido retorna 401', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', 'Bearer token-invalido');
    expect(res.status).toBe(401);
  });

  it('POST /auth/set-password sem token retorna 401', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/set-password')
      .send({ password: 'OutraSenhaForte123' });
    expect(res.status).toBe(401);
  });

  it('POST /auth/refresh troca um refresh token válido por um novo par de tokens', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerPayload.email, password: registerPayload.password });

    const res = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: login.body.refreshToken });

    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeDefined();
    expect(res.body.refreshToken).toBeDefined();
    expect(res.body.user.email).toBe(registerPayload.email);

    // O novo access token precisa funcionar de verdade em rota protegida.
    const me = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('POST /auth/refresh com token inválido retorna 401', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: 'token-invalido' });
    expect(res.status).toBe(401);
  });

  it('POST /auth/refresh com o access token (secret errado) retorna 401', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerPayload.email, password: registerPayload.password });

    const res = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: login.body.accessToken });
    expect(res.status).toBe(401);
  });

  describe('sessão no cookie HttpOnly (modo do app atual)', () => {
    const cookieOf = (res: request.Response) => {
      const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
      return (raw ?? []).find((c) => c.startsWith('lumina_rt='));
    };
    const loginWithCookie = () =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set('X-Lumina-Refresh', 'cookie')
        .send({ email: registerPayload.email, password: registerPayload.password });

    it('login grava o refresh no cookie HttpOnly e não o devolve no corpo', async () => {
      const res = await loginWithCookie();
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeUndefined();
      const cookie = cookieOf(res);
      expect(cookie).toBeDefined();
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Strict/i);
      expect(cookie).toMatch(/Path=\/(api\/)?auth/);
      expect(cookie).toMatch(/Max-Age=\d+/);
    });

    it('sem o cabeçalho do app, o login continua como antes (versões antigas)', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: registerPayload.email, password: registerPayload.password });
      expect(res.body.refreshToken).toBeDefined();
      expect(cookieOf(res)).toBeUndefined();
    });

    it('refresh pelo cookie renova a sessão e gira o cookie', async () => {
      const login = await loginWithCookie();
      const cookie = cookieOf(login)!.split(';')[0];
      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('X-Lumina-Refresh', 'cookie')
        .set('Cookie', cookie)
        .send({});
      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
      expect(res.body.refreshToken).toBeUndefined();
      expect(cookieOf(res)).toBeDefined();
      const me = await request(app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`);
      expect(me.status).toBe(200);
    });

    it('o cookie sem o cabeçalho do app é ignorado (proteção contra CSRF)', async () => {
      const login = await loginWithCookie();
      const cookie = cookieOf(login)!.split(';')[0];
      const res = await request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie).send({});
      expect(res.status).toBe(401);
    });

    it('migração: o token antigo no corpo vira cookie e sai do corpo', async () => {
      const legacy = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: registerPayload.email, password: registerPayload.password });
      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('X-Lumina-Refresh', 'cookie')
        .send({ refreshToken: legacy.body.refreshToken });
      expect(res.status).toBe(200);
      expect(res.body.refreshToken).toBeUndefined();
      expect(cookieOf(res)).toBeDefined();
    });

    it('cookie inválido: 401 e o cookie é apagado', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('X-Lumina-Refresh', 'cookie')
        .set('Cookie', 'lumina_rt=token-invalido')
        .send({});
      expect(res.status).toBe(401);
      expect(cookieOf(res)).toMatch(/lumina_rt=;/);
    });

    it('logout encerra a sessão deste aparelho: o mesmo cookie não renova mais', async () => {
      const login = await loginWithCookie();
      const cookie = cookieOf(login)!.split(';')[0];
      const out = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('X-Lumina-Refresh', 'cookie')
        .set('Cookie', cookie)
        .send({});
      expect(out.status).toBe(204);
      expect(cookieOf(out)).toMatch(/lumina_rt=;/);
      const again = await request(app.getHttpServer())
        .post('/auth/refresh')
        .set('X-Lumina-Refresh', 'cookie')
        .set('Cookie', cookie)
        .send({});
      expect(again.status).toBe(401);
    });

    it('logout sem sessão responde 204 sem erro', async () => {
      const out = await request(app.getHttpServer()).post('/auth/logout').set('X-Lumina-Refresh', 'cookie').send({});
      expect(out.status).toBe(204);
    });
  });

  it('POST /auth/set-password numa conta que já tem senha retorna 409', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: registerPayload.email, password: registerPayload.password });

    const res = await request(app.getHttpServer())
      .post('/auth/set-password')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ password: 'OutraSenhaForte123' });

    expect(res.status).toBe(409);
  });

  it('cadastra professor e impede autoatribuição de perfis privilegiados', async () => {
    const teacher = await request(app.getHttpServer()).post('/auth/register').send({
      ...registerPayload,
      email: 'professora@exemplo.com',
      username: 'professora.teste',
      accountType: 'TEACHER',
      teacherSubject: 'Matemática',
    });
    expect(teacher.status).toBe(201);
    expect(teacher.body.user.accountType).toBe('TEACHER');
    expect(teacher.body.user.teacherSubject).toBe('Matemática');

    const privileged = await request(app.getHttpServer()).post('/auth/register').send({
      ...registerPayload,
      email: 'admin.teste@exemplo.com',
      username: 'admin.teste.publico',
      accountType: 'ADMIN',
    });
    expect(privileged.status).toBe(400);

    // Sem matéria, a conta nasce na etapa que pede as matérias.
    const teacherWithoutSubject = await request(app.getHttpServer()).post('/auth/register').send({
      ...registerPayload,
      email: 'professor.sem.materia@exemplo.com',
      username: 'professor.sem.materia',
      accountType: 'TEACHER',
    });
    expect(teacherWithoutSubject.status).toBe(201);
    expect(teacherWithoutSubject.body.user).toMatchObject({ accountType: 'TEACHER', signupStep: 'SUBJECTS' });
  });

  it('aluno com o cadastro pela metade só usa as rotas do cadastro', async () => {
    const created = await request(app.getHttpServer()).post('/auth/register').send({ ...registerPayload, email: 'pagando@exemplo.com', username: 'aluna.pagando' });
    expect(created.body.user.signupStep).toBe('PLAN');
    const auth = `Bearer ${created.body.accessToken}`;
    const get = (path: string) => request(app.getHttpServer()).get(path).set('Authorization', auth);

    expect((await get('/auth/me')).status).toBe(200);
    const blocked = await get('/questions');
    expect(blocked.status).toBe(403);
    expect(blocked.body.message).toBe('Conclua seu cadastro para usar a Lumina.');
    // Virar direção criando uma instituição por fora também não passa.
    expect((await request(app.getHttpServer()).post('/institutions').set('Authorization', auth).send({ name: 'Atalho', email: 'atalho@escola.com' })).status).toBe(403);

    // Nem a etapa seguinte sem confirmar o e-mail e pagar.
    expect((await request(app.getHttpServer()).post('/signup/advance').set('Authorization', auth).send({ from: 'PLAN' })).status).toBe(403);
    expect((await get('/auth/me')).body.signupStep).toBe('PLAN');
  });

  it('salva, consulta e limpa o vestibular-alvo da conta', async () => {
    fakePrisma.finishSignups();
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email: registerPayload.email, password: registerPayload.password });
    const authorization = `Bearer ${login.body.accessToken}`;
    const saved = await request(app.getHttpServer()).post('/user/vestibular').set('Authorization', authorization).send({ customName: 'ENEM', targetDate: '2027-11-07' });
    expect(saved.status).toBe(201);
    const read = await request(app.getHttpServer()).get('/user/vestibular').set('Authorization', authorization);
    expect(read.body.customName).toBe('ENEM');
    const cleared = await request(app.getHttpServer()).post('/user/vestibular').set('Authorization', authorization).send({ customName: null });
    expect(cleared.status).toBe(201);
    expect(cleared.body.customName).toBeNull();
    expect(cleared.body.targetDate).toBeNull();
  });

  it('POST /auth/logout-all invalida access e refresh tokens antigos e permite novo login', async () => {
    const account = { ...registerPayload, email: 'sessoes@exemplo.com', username: 'sessoes.teste' };
    const first = await request(app.getHttpServer()).post('/auth/register').send(account);
    expect(first.status).toBe(201);

    const logout = await request(app.getHttpServer()).post('/auth/logout-all')
      .set('Authorization', `Bearer ${first.body.accessToken}`);
    expect(logout.status).toBe(204);

    const oldAccess = await request(app.getHttpServer()).get('/auth/me')
      .set('Authorization', `Bearer ${first.body.accessToken}`);
    expect(oldAccess.status).toBe(401);

    const oldRefresh = await request(app.getHttpServer()).post('/auth/refresh')
      .send({ refreshToken: first.body.refreshToken });
    expect(oldRefresh.status).toBe(401);

    const second = await request(app.getHttpServer()).post('/auth/login')
      .send({ email: account.email, password: account.password });
    expect(second.status).toBe(200);
    const newAccess = await request(app.getHttpServer()).get('/auth/me')
      .set('Authorization', `Bearer ${second.body.accessToken}`);
    expect(newAccess.status).toBe(200);
  });

  it('lista sessões e encerra apenas a sessão escolhida', async () => {
    const account = { ...registerPayload, email: 'individual@exemplo.com', username: 'individual.teste' };
    const first = await request(app.getHttpServer()).post('/auth/register').send(account);
    const second = await request(app.getHttpServer()).post('/auth/login').send({ email: account.email, password: account.password });
    const listed = await request(app.getHttpServer()).get('/auth/sessions').set('Authorization', `Bearer ${first.body.accessToken}`);
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(2);
    const current = listed.body.find((session: { current: boolean }) => session.current);
    expect(current).toBeDefined();
    expect((await request(app.getHttpServer()).delete(`/auth/sessions/${current.id}`).set('Authorization', `Bearer ${first.body.accessToken}`)).status).toBe(204);
    expect((await request(app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${first.body.accessToken}`)).status).toBe(401);
    expect((await request(app.getHttpServer()).post('/auth/refresh').send({ refreshToken: first.body.refreshToken })).status).toBe(401);
    expect((await request(app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${second.body.accessToken}`)).status).toBe(200);
  });

  it('troca a senha, exige a atual e revoga todas as sessões', async () => {
    const account = { ...registerPayload, email: 'troca.senha@exemplo.com', username: 'troca.senha' };
    const first = await request(app.getHttpServer()).post('/auth/register').send(account);
    const second = await request(app.getHttpServer()).post('/auth/login').send({ email: account.email, password: account.password });
    const wrong = await request(app.getHttpServer()).post('/auth/change-password')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .send({ currentPassword: 'SenhaErrada', newPassword: 'NovaSenhaForte456' });
    expect(wrong.status).toBe(401);
    const changed = await request(app.getHttpServer()).post('/auth/change-password')
      .set('Authorization', `Bearer ${first.body.accessToken}`)
      .send({ currentPassword: account.password, newPassword: 'NovaSenhaForte456' });
    expect(changed.status).toBe(204);
    expect((await request(app.getHttpServer()).get('/auth/me').set('Authorization', `Bearer ${second.body.accessToken}`)).status).toBe(401);
    expect((await request(app.getHttpServer()).post('/auth/login').send({ email: account.email, password: account.password })).status).toBe(401);
    expect((await request(app.getHttpServer()).post('/auth/login').send({ email: account.email, password: 'NovaSenhaForte456' })).status).toBe(200);
  });

  it('expõe cargo e permissões efetivas e protege a listagem de cargos por RBAC', async () => {
    fakePrisma.finishSignups();
    const login = await request(app.getHttpServer()).post('/auth/login').send({ email: registerPayload.email, password: registerPayload.password });
    const authorization = `Bearer ${login.body.accessToken}`;
    const access = await request(app.getHttpServer()).get('/workspaces/me/access').set('Authorization', authorization);
    expect(access.status).toBe(200);
    expect(access.body[0].role.name).toBe('Owner');
    expect(access.body[0].permissions).toEqual(['*']);
    const roles = await request(app.getHttpServer()).get(`/workspaces/${access.body[0].workspace.id}/roles`).set('Authorization', authorization);
    expect(roles.status).toBe(200);
    expect(roles.body.some((role: { name: string }) => role.name === 'Owner')).toBe(true);
    const denied = await request(app.getHttpServer()).get(`/workspaces/${randomUUID()}/roles`).set('Authorization', authorization);
    expect(denied.status).toBe(403);
  });
});
