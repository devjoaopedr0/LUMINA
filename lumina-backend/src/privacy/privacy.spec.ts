import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { accessEventFor } from './access-log.interceptor';
import { AccessLogService } from './access-log.service';
import { ACCESS_LOG_RETENTION_DAYS, EXPORT_HIDDEN_FIELDS, USER_LINKS } from './account-data';
import { AccountDeletionService, removedEmail } from './account-deletion.service';

const USER = '7d9f6c1e-0f7b-4a52-9f0e-0c8f3f8b7a11';

/** Ligações com User declaradas no schema: "Modelo.campo". */
function schemaLinks(): string[] {
  const schema = readFileSync(join(__dirname, '..', '..', 'prisma', 'schema.prisma'), 'utf8');
  const links: string[] = [];
  for (const [, model, body] of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    for (const [, args] of body.matchAll(/^\s*\w+\s+User\??\s+@relation\(([^)]*)\)/gm)) {
      const fields = /fields:\s*\[([^\]]+)\]/.exec(args)?.[1];
      if (fields) links.push(`${model}.${fields.trim()}`);
    }
  }
  return links;
}

describe('regras de cada tabela', () => {
  it('toda ligação com User tem uma regra (tabela nova precisa de decisão)', () => {
    const declared = USER_LINKS.map((l) => `${l.model}.${l.field}`);
    const inSchema = schemaLinks();
    expect(inSchema.length).toBeGreaterThan(70);
    expect(inSchema.filter((link) => !declared.includes(link))).toEqual([]);
    expect(declared.filter((link) => !inSchema.includes(link))).toEqual([]);
    expect(new Set(declared).size).toBe(declared.length);
  });

  it('segredos e denúncias contra a pessoa não entram na cópia', () => {
    const exported = (model: string, field: string) => USER_LINKS.find((l) => l.model === model && l.field === field)?.exported;
    expect(exported('PasswordResetToken', 'userId')).toBe(false);
    expect(exported('EmailVerificationCode', 'userId')).toBe(false);
    expect(exported('GroupReport', 'targetUserId')).toBe(false);
    expect(exported('PedagogicalAlert', 'teacherId')).toBe(false);
    for (const field of ['passwordHash', 'tokenHash', 'codeHash', 'googleId']) expect(EXPORT_HIDDEN_FIELDS.has(field)).toBe(true);
  });

  it('respostas da turma e cobranças ficam; o pessoal sai', () => {
    const rule = (model: string, field = 'userId') => USER_LINKS.find((l) => l.model === model && l.field === field)?.onDelete;
    expect([rule('ClassMember'), rule('SimulationSubmission'), rule('AnswerSheetSubmission', 'studentId'), rule('Subscription')]).toEqual(['keep', 'keep', 'keep', 'keep']);
    expect([rule('Essay'), rule('Flashcard'), rule('GroupMessage', 'authorId'), rule('AuthSession'), rule('Notification')]).toEqual(['delete', 'delete', 'delete', 'delete', 'delete']);
    expect(rule('QuestionAttempt')).toBe('performance');
  });

  it('acervo da plataforma nunca é apagado junto', () => {
    for (const model of ['Formula', 'Repertoire']) expect(USER_LINKS.find((l) => l.model === model)?.where).toEqual({ isPlatform: false });
  });
});

describe('registro de acessos', () => {
  it.each([
    ['POST', '/auth/login', undefined, { user: { id: USER } }, 'login'],
    ['POST', '/auth/register', undefined, { user: { id: USER } }, 'signup'],
    ['POST', '/auth/refresh/', undefined, { user: { id: USER } }, 'refresh'],
    ['GET', '/auth/google/callback', USER, undefined, 'google'],
    ['GET', '/study/daily', USER, { x: 1 }, 'activity'],
  ])('%s %s vira %s', (method, path, requestUser, body, event) => {
    expect(accessEventFor(method, path, requestUser, body)).toEqual({ userId: USER, event });
  });

  it('sem conta, não registra', () => {
    expect(accessEventFor('GET', '/health', undefined, { status: 'ok' })).toBeNull();
    expect(accessEventFor('POST', '/auth/login', undefined, null)).toBeNull();
    expect(accessEventFor('POST', '/auth/login', undefined, { user: { id: 7 } })).toBeNull();
  });

  it('uso comum entra uma vez por hora; entradas, sempre', async () => {
    const createMany = vi.fn(async () => ({ count: 1 }));
    const service = new AccessLogService({ accessLog: { createMany } } as never);
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 2, 10, minute));
    await service.record(USER, '203.0.113.1', 'activity', at(1));
    await service.record(USER, '203.0.113.1', 'activity', at(40));
    await service.record(USER, '203.0.113.2', 'activity', at(41));
    await service.record(USER, '203.0.113.1', 'login', at(42));
    await service.record(USER, '203.0.113.1', 'login', at(43));
    expect(createMany).toHaveBeenCalledTimes(4);
    expect((createMany.mock.calls[0] as unknown as [{ data: Array<{ bucket: Date }> }])[0].data[0].bucket).toEqual(at(0));
  });

  it('falha no banco não derruba a requisição', async () => {
    const service = new AccessLogService({ accessLog: { createMany: vi.fn().mockRejectedValue(new Error('fora')) } } as never);
    await expect(service.record(USER, '1.1.1.1', 'login')).resolves.toBeUndefined();
  });

  it('apaga só o que passou de 6 meses', async () => {
    const deleteMany = vi.fn(async () => ({ count: 3 }));
    const now = new Date('2026-12-02T12:00:00Z');
    expect(await new AccessLogService({ accessLog: { deleteMany } } as never).purge(now)).toBe(3);
    const limit = (deleteMany.mock.calls[0] as unknown as [{ where: { createdAt: { lt: Date } } }])[0].where.createdAt.lt;
    expect((now.getTime() - limit.getTime()) / 86_400_000).toBe(ACCESS_LOG_RETENTION_DAYS);
    expect(ACCESS_LOG_RETENTION_DAYS).toBeGreaterThanOrEqual(182);
  });
});

describe('exclusão da conta', () => {
  const build = (user: object | null, extra: { paid?: number; yearly?: number; groups?: Array<{ name: string }>; allowed?: boolean } = {}) => {
    const prisma = {
      user: { findUnique: vi.fn(async () => user) },
      subscription: { count: vi.fn(async ({ where }: any) => (where.billingType ? extra.yearly : extra.paid) ?? 0) },
      studyGroup: { findMany: vi.fn(async () => extra.groups ?? []) },
      $transaction: vi.fn(async () => undefined),
    };
    const limits = { allow: vi.fn(async () => extra.allowed ?? true) };
    return { service: new AccountDeletionService(prisma as never, limits as never), prisma };
  };
  const student = { id: USER, status: 'ACTIVE', accountType: 'STUDENT_INDEPENDENT', passwordHash: null, deletedAt: null };

  it('aluno com a confirmação: exclui', async () => {
    const { service, prisma } = build(student);
    await service.delete(USER, { confirmation: ' excluir ' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['professor', { ...student, accountType: 'TEACHER' }, {}, 'atendimento'],
    ['administração', { ...student, accountType: 'ADMIN' }, {}, 'atendimento'],
    ['sem a palavra', student, {}, 'EXCLUIR'],
    ['assinatura paga', student, { paid: 1 }, 'Cancele a assinatura'],
    ['anual com cobranças em andamento', student, { paid: 1, yearly: 1 }, 'Escreva para o apoio'],
    ['dono de grupo com membros', student, { groups: [{ name: 'Física 3º A' }] }, 'Física 3º A'],
    ['muitas tentativas', student, { allowed: false }, 'Muitas tentativas'],
    ['conta já excluída', { ...student, deletedAt: new Date() }, {}, 'não encontrada'],
  ])('%s: não exclui', async (_case, user, extra, message) => {
    const { service, prisma } = build(user, extra);
    const confirmation = _case === 'sem a palavra' ? 'sim' : 'EXCLUIR';
    await expect(service.delete(USER, { confirmation })).rejects.toThrow(message);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('conta com senha: precisa da senha certa', async () => {
    const bcrypt = await import('bcrypt');
    const { service, prisma } = build({ ...student, passwordHash: await bcrypt.hash('SenhaCerta123', 4) });
    await expect(service.delete(USER, { confirmation: 'EXCLUIR', password: 'errada' })).rejects.toThrow('Senha incorreta');
    await expect(service.delete(USER, { confirmation: 'EXCLUIR' })).rejects.toThrow('Senha incorreta');
    await service.delete(USER, { confirmation: 'EXCLUIR', password: 'SenhaCerta123' });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('o e-mail novo nunca recebe nada e libera o antigo', () => {
    expect(removedEmail(USER)).toBe(`removido-${USER}@conta-excluida.invalid`);
  });
});
