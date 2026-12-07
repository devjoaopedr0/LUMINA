import { describe, expect, it, vi } from 'vitest';
import { AccountType } from '@prisma/client';
import { ExamCalendarService, examView, validCalendarDay } from './exam-calendar.module';
import type { PrismaService } from '../database/prisma.service';
import type { UserWithProfile } from '../users/users.repository';

// 06/12/2026, 15h em Brasília.
const now = new Date('2026-12-06T18:00:00Z');
const student = { id: 'u1', accountType: AccountType.STUDENT_INSTITUTION } as UserWithProfile;
const teacher = { id: 't1', accountType: AccountType.TEACHER } as UserWithProfile;
const row = (over: object = {}) => ({ id: 'x1', userId: 'u1', title: 'Prova', date: '2027-03-14', catalogKey: null, createdAt: now, ...over });

function setup(upcoming = 0) {
  const prisma = {
    studentExam: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      count: vi.fn().mockResolvedValue(upcoming),
      create: vi.fn(({ data }) => Promise.resolve(row(data))),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  return { prisma, service: new ExamCalendarService(prisma as unknown as PrismaService) };
}

describe('ExamCalendarService', () => {
  it('só alunos usam o calendário', async () => {
    const { service } = setup();
    expect(() => service.catalog(teacher, now)).toThrow('alunos');
    await expect(service.mine(teacher, now)).rejects.toThrow('alunos');
  });

  it('marca uma prova do catálogo com a data de hoje do catálogo', async () => {
    const { service, prisma } = setup();
    const view = await service.add(student, { catalogKey: 'enem-1:2027' }, now);
    expect(prisma.studentExam.create.mock.calls[0][0].data).toEqual({ userId: 'u1', title: 'ENEM 2027 · 1º dia', date: '2027-11-07', catalogKey: 'enem-1:2027' });
    expect(view).toMatchObject({ status: 'PREVISTA', focus: 'ENEM_DIA_1', daysLeft: 336 });
  });

  it('marcar de novo a mesma prova não duplica', async () => {
    const { service, prisma } = setup();
    prisma.studentExam.findFirst.mockResolvedValue(row({ title: 'ENEM 2027 · 1º dia', date: '2027-11-07', catalogKey: 'enem-1:2027' }));
    await service.add(student, { catalogKey: 'enem-1:2027' }, now);
    expect(prisma.studentExam.create).not.toHaveBeenCalled();
  });

  it('recusa prova do catálogo que já passou, chave inválida e excesso', async () => {
    await expect(setup().service.add(student, { catalogKey: 'fuvest-1:2026' }, now)).rejects.toThrow('já aconteceu');
    await expect(setup().service.add(student, { catalogKey: 'xyz:2027' }, now)).rejects.toThrow('catálogo');
    await expect(setup(20).service.add(student, { catalogKey: 'enem-1:2027' }, now)).rejects.toThrow('até 20 provas');
  });

  it('prova própria: nome e data válidos, no futuro e até 3 anos', async () => {
    const { service, prisma } = setup();
    await service.add(student, { title: '  Simulado do colégio ', date: '2027-03-14' }, now);
    expect(prisma.studentExam.create.mock.calls[0][0].data).toEqual({ userId: 'u1', title: 'Simulado do colégio', date: '2027-03-14', catalogKey: null });
    await expect(service.add(student, { title: 'X', date: '2027-03-14' }, now)).rejects.toThrow('nome');
    await expect(service.add(student, { title: 'Prova', date: '2027-02-30' }, now)).rejects.toThrow('data');
    await expect(service.add(student, { title: 'Prova', date: '2026-12-05' }, now)).rejects.toThrow('já passou');
    await expect(service.add(student, { title: 'Prova', date: '2030-12-06' }, now)).rejects.toThrow('3 anos');
    // A prova de hoje ainda pode ser marcada.
    await expect(service.add(student, { title: 'Prova', date: '2026-12-06' }, now)).resolves.toMatchObject({ daysLeft: 0, status: 'PROPRIA' });
  });

  it('a lista usa a data ao vivo do catálogo e esconde provas antigas', async () => {
    const { service, prisma } = setup();
    prisma.studentExam.findMany.mockResolvedValue([
      row({ id: 'a', title: 'Antiga', date: '2026-11-20' }),
      row({ id: 'b', title: 'Fuvest', date: '2026-12-01', catalogKey: 'fuvest-2:2026' }),
      row({ id: 'c', title: 'Recente', date: '2026-12-02' }),
    ]);
    const list = await service.mine(student, now);
    expect(list.map((e) => e.id)).toEqual(['c', 'b']);
    expect(list[1]).toMatchObject({ date: '2026-12-06', endDate: '2026-12-07', status: 'CONFIRMADA', dateChanged: true, daysLeft: 0 });
  });

  it('tirar uma prova só vale para as do próprio aluno', async () => {
    const { service, prisma } = setup();
    prisma.studentExam.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.remove(student, 'x9')).rejects.toThrow('não encontrada');
    expect(prisma.studentExam.deleteMany).toHaveBeenCalledWith({ where: { id: 'x9', userId: 'u1' } });
  });
});

describe('examView e datas', () => {
  it('quando a banca confirma outra data, a prova marcada acompanha', () => {
    const view = examView(row({ title: 'ENEM 2027 · 1º dia', date: '2027-11-07', catalogKey: 'enem-1:2027' }), '2027-06-01', () => ({
      key: 'enem-1:2027', phaseId: 'enem-1', title: 'ENEM 2027 · 1º dia', description: '', date: '2027-11-14', endDate: null, status: 'CONFIRMADA', source: 'https://inep.test', focus: 'ENEM_DIA_1',
    }));
    expect(view).toMatchObject({ date: '2027-11-14', status: 'CONFIRMADA', dateChanged: true, source: 'https://inep.test' });
  });

  it('datas do calendário', () => {
    expect(validCalendarDay('2028-02-29')).toBe(true);
    expect(validCalendarDay('2027-02-29')).toBe(false);
    expect(validCalendarDay('2027-13-01')).toBe(false);
  });
});
