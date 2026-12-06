import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AnswerKeysService } from './answer-keys/answer-keys.service';
import type { PrismaService } from './database/prisma.service';
import { EssayCorrectionService } from './essay-correction/essay-correction.service';
import type { TeacherAnalyticsService } from './institutional-analytics/teacher-analytics.service';
import { MaterialsService } from './materials/materials.service';
import type { SkillMasteryService } from './questions/enem-skills/skill-mastery.service';
import { ReportsService } from './reports/reports.service';

/**
 * Acesso cruzado: um usuário tenta usar o id de um registro de outra pessoa
 * (outra escola, outra turma, outro aluno). A resposta é 404 ou 403 e nada é
 * lido ou alterado. Os mocks filtram de verdade pelo dono, como o banco faria:
 * se o serviço esquecer o filtro, o registro alheio aparece e o teste falha.
 */

/** findFirst que só devolve a linha quando todos os campos do `where` batem. */
function ownedFindFirst<T extends Record<string, unknown>>(rows: T[]) {
  return vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
    return rows.find((row) => Object.entries(where).every(([field, value]) => typeof value === 'object' || row[field] === value)) ?? null;
  });
}

describe('acesso cruzado: relatórios salvos', () => {
  const snapshot = { id: 'rel-1', requestedById: 'prof-escola-a', type: 'CLASS', title: 'Turma A', periodLabel: '2026-11', automatic: false, createdAt: new Date(), data: {} };
  const service = () =>
    new ReportsService(
      { reportSnapshot: { findFirst: ownedFindFirst([snapshot]) } } as unknown as PrismaService,
      {} as TeacherAnalyticsService,
      {} as SkillMasteryService,
    );

  it('quem pediu o relatório abre', async () => {
    await expect(service().getSnapshot('prof-escola-a', 'rel-1')).resolves.toMatchObject({ id: 'rel-1' });
  });

  it('professor de outra escola recebe 404 com o id do relatório', async () => {
    await expect(service().getSnapshot('prof-escola-b', 'rel-1')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('acesso cruzado: fotos da redação', () => {
  const scan = { id: 'scan-1', userId: 'aluna-a', status: 'READY', theme: 'Tema', title: null, lineCount: 20, ocrConfidence: 0.9, essayId: null, updatedAt: new Date(), pages: [] };
  const setup = () => {
    const prisma = {
      essayScan: { findFirst: ownedFindFirst([scan]), update: vi.fn() },
      essayScanPage: {
        findFirst: vi.fn(async ({ where }: { where: { scanId: string; scan: { userId: string } } }) =>
          where.scanId === scan.id && where.scan.userId === scan.userId ? { mimeType: 'image/jpeg', image: new Uint8Array([1]) } : null,
        ),
        deleteMany: vi.fn(),
      },
      essay: { create: vi.fn() },
      $transaction: vi.fn(),
    };
    return { prisma, service: new EssayCorrectionService(prisma as never, {} as never) };
  };

  it('outro aluno não vê, não baixa a foto, não repete, não apaga e não confirma', async () => {
    const { prisma, service } = setup();
    await expect(service.getScan('aluno-b', 'scan-1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getScanPage('aluno-b', 'scan-1', 0)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.retryScan('aluno-b', 'scan-1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.deleteScanImages('aluno-b', 'scan-1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.confirmScan('aluno-b', 'scan-1', { text: 'Texto.', theme: 'Tema' })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.essayScan.update).not.toHaveBeenCalled();
    expect(prisma.essayScanPage.deleteMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('a dona abre a foto', async () => {
    const { service } = setup();
    await expect(service.getScanPage('aluna-a', 'scan-1', 0)).resolves.toMatchObject({ mimeType: 'image/jpeg' });
  });

  it('outro aluno não abre a correção de uma redação alheia', async () => {
    const prisma = { essay: { findFirst: ownedFindFirst([{ id: 'red-1', userId: 'aluna-a', version: 1, correction: null }]) } };
    const service = new EssayCorrectionService(prisma as never, {} as never);
    await expect(service.getCorrection('aluno-b', 'red-1')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('acesso cruzado: materiais', () => {
  it('professor de outra turma que vê o material não consegue apagá-lo', async () => {
    const material = { id: 'm1', ownerId: 'prof-a', classId: 'turma-a', title: 'Lista', file: null };
    const prisma = {
      // O professor B é membro da turma A (por exemplo, como aluno de um curso), então vê o material…
      class: { findMany: vi.fn().mockResolvedValue([{ id: 'turma-a' }]), count: vi.fn().mockResolvedValue(0) },
      material: { findFirst: vi.fn().mockResolvedValue(material), delete: vi.fn() },
    };
    const service = new MaterialsService(prisma as unknown as PrismaService);
    // …mas não é dono nem professor da turma: 403, e nada é apagado.
    await expect(service.remove('m1', 'prof-b')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.class.count).toHaveBeenCalledWith({ where: { id: 'turma-a', teachers: { some: { userId: 'prof-b' } } } });
    expect(prisma.material.delete).not.toHaveBeenCalled();
  });

  it('quem não frequenta a turma nem encontra o material para apagar', async () => {
    const prisma = {
      class: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn() },
      material: { findFirst: vi.fn().mockResolvedValue(null), delete: vi.fn() },
    };
    const service = new MaterialsService(prisma as unknown as PrismaService);
    await expect(service.remove('m1', 'prof-outra-escola')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.material.delete).not.toHaveBeenCalled();
  });
});

describe('acesso cruzado: gabaritos', () => {
  const keys = {
    'key-prof-a': { id: 'key-prof-a', origin: 'TEACHER', createdBy: 'prof-a', exam: { name: 'Simulado' } },
    'key-oficial': { id: 'key-oficial', origin: 'OFFICIAL', createdBy: 'admin', exam: { name: 'ENEM' } },
  } as const;
  const setup = () => {
    const prisma = {
      answerKey: {
        findUnique: vi.fn(async ({ where }: { where: { id: keyof typeof keys } }) => keys[where.id] ?? null),
        update: vi.fn(),
      },
      answerKeyItem: { deleteMany: vi.fn() },
      $transaction: vi.fn(),
    };
    return { prisma, service: new AnswerKeysService(prisma as never) };
  };

  it('outro professor não muda o status nem revisa o gabarito de um colega', async () => {
    const { prisma, service } = setup();
    const other = { id: 'prof-b', accountType: 'TEACHER' };
    await expect(service.setStatus(other, 'key-prof-a', 'ARCHIVED' as never)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.revise(other, 'key-prof-a', { items: [], correctionNote: 'x' } as never)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.answerKey.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('gabarito oficial só o admin altera, nem o professor nem a gestão', async () => {
    const { prisma, service } = setup();
    await expect(service.setStatus({ id: 'prof-a', accountType: 'TEACHER' }, 'key-oficial', 'ARCHIVED' as never)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.setStatus({ id: 'dir', accountType: 'DIRECTOR' }, 'key-oficial', 'ARCHIVED' as never)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.answerKey.update).not.toHaveBeenCalled();
  });

  it('id inexistente é 404', async () => {
    const { service } = setup();
    await expect(service.setStatus({ id: 'prof-a', accountType: 'TEACHER' }, 'nao-existe', 'ARCHIVED' as never)).rejects.toBeInstanceOf(NotFoundException);
  });
});
