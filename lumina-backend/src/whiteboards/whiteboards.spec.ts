import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import type { QuestionAccessService } from '../questions/question-access.service';
import { MAX_SCENE_BYTES, cleanScene, cleanTimestamps, formatMoment } from './whiteboard-rules';
import { WhiteboardsService } from './whiteboards.service';

describe('quadro branco: regras', () => {
  it('guarda só o desenho: tira apagados, imagens e o resto do appState', () => {
    const scene = cleanScene({
      elements: [{ id: 'a', type: 'freedraw' }, { id: 'b', type: 'image' }, { id: 'c', type: 'text', isDeleted: true }, null],
      appState: { viewBackgroundColor: '#fff', zoom: { value: 1 }, collaborators: new Map(), openDialog: 'x' },
    });
    expect(scene.elements.map((e) => e.id)).toEqual(['a']);
    expect(scene.appState).toEqual({ viewBackgroundColor: '#fff', zoom: { value: 1 } });
  });

  it('recusa cena inválida ou grande demais', () => {
    expect(() => cleanScene(null)).toThrow();
    expect(() => cleanScene({ elements: 'x' })).toThrow();
    const big = { elements: [{ id: 'a', type: 'text', text: 'x'.repeat(MAX_SCENE_BYTES) }] };
    expect(() => cleanScene(big)).toThrow(/grande demais/);
  });

  it('momentos da aula: válidos, sem repetidos e em ordem', () => {
    expect(cleanTimestamps([{ seconds: 90, label: 'Fórmula' }, { seconds: 12.7, label: ' início ' }, { seconds: 90 }, { seconds: -1 }, { seconds: 'x' }])).toEqual([
      { seconds: 12, label: 'início' },
      { seconds: 90, label: 'Fórmula' },
    ]);
    expect(cleanTimestamps(undefined)).toEqual([]);
    expect(formatMoment(7)).toBe('0:07');
    expect(formatMoment(3729)).toBe('1:02:09');
  });
});

describe('quadro branco: dono e versões', () => {
  const access = { assertCanUse: vi.fn().mockResolvedValue(undefined) } as unknown as QuestionAccessService;
  const scene = { elements: [{ id: 'a', type: 'freedraw' }], appState: {} };
  const note = { id: 'n1', userId: 'ana', kind: 'QUESTION', questionId: 'q1', attemptId: null, videoId: null, title: 't', topicId: null, scene, timestamps: [], version: 3, createdAt: new Date(), updatedAt: new Date() };

  function setup(over: Record<string, unknown> = {}) {
    const prisma = {
      question: { findUnique: vi.fn().mockResolvedValue({ workspaceId: 'w', subject: 'Matemática', topic: 'Frações', topicId: 't1' }) },
      questionAttempt: { findFirst: vi.fn().mockResolvedValue(null) },
      whiteboardNote: {
        findUnique: vi.fn().mockResolvedValue({ id: 'n1', version: 3 }),
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      ...over,
    };
    return { prisma, service: new WhiteboardsService(prisma as unknown as PrismaService, access) };
  }

  it('busca e apaga sempre filtrando pelo dono', async () => {
    const { prisma, service } = setup();
    await expect(service.getById('bia', 'n1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.whiteboardNote.findFirst).toHaveBeenCalledWith({ where: { id: 'n1', userId: 'bia' } });
    await expect(service.remove('bia', 'n1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.whiteboardNote.deleteMany).toHaveBeenCalledWith({ where: { id: 'n1', userId: 'bia' } });
  });

  it('versão antiga não sobrescreve a mais nova (409 com a versão atual)', async () => {
    const { prisma, service } = setup();
    await expect(service.save('ana', { kind: 'QUESTION', questionId: 'q1', scene, baseVersion: 2 })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.whiteboardNote.updateMany).not.toHaveBeenCalled();
  });

  it('grava só se a versão ainda for a mesma', async () => {
    const { prisma, service } = setup();
    prisma.whiteboardNote.findUnique.mockResolvedValueOnce({ id: 'n1', version: 3 }).mockResolvedValueOnce({ ...note, version: 4 });
    const saved = await service.save('ana', { kind: 'QUESTION', questionId: 'q1', scene, baseVersion: 3 });
    expect(prisma.whiteboardNote.updateMany.mock.calls[0][0].where).toEqual({ id: 'n1', userId: 'ana', version: 3 });
    expect(saved.version).toBe(4);
  });

  it('não liga o quadro à tentativa de outra pessoa', async () => {
    const { service } = setup();
    await expect(service.save('ana', { kind: 'QUESTION', questionId: 'q1', attemptId: '00000000-0000-0000-0000-000000000000', scene, baseVersion: 3 }))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('questão que o aluno não pode ver não recebe quadro', async () => {
    const denied = { assertCanUse: vi.fn().mockRejectedValue(new NotFoundException()) } as unknown as QuestionAccessService;
    const { prisma } = setup();
    const service = new WhiteboardsService(prisma as unknown as PrismaService, denied);
    await expect(service.save('ana', { kind: 'QUESTION', questionId: 'q1', scene, baseVersion: 0 })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.whiteboardNote.create).not.toHaveBeenCalled();
  });
});
