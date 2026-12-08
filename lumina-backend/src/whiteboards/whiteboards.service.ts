import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, WhiteboardNote } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { QuestionAccessService } from '../questions/question-access.service';
import { SaveWhiteboardDto, WhiteboardTargetQueryDto } from './whiteboards.dto';
import { SceneError, cleanScene, cleanTimestamps, type VideoMoment } from './whiteboard-rules';

const LIST_LIMIT = 100;

/**
 * Quadro branco do aluno: um por questão e um por videoaula. Tudo é do dono:
 * cada consulta filtra pelo usuário da sessão, e a anotação de outra pessoa
 * simplesmente não existe para quem pede (404).
 */
@Injectable()
export class WhiteboardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: QuestionAccessService,
  ) {}

  private where(userId: string, target: WhiteboardTargetQueryDto): Prisma.WhiteboardNoteWhereUniqueInput {
    return target.kind === 'QUESTION'
      ? { userId_questionId: { userId, questionId: target.questionId! } }
      : { userId_videoId: { userId, videoId: target.videoId! } };
  }

  /** A anotação do aluno nesta questão ou videoaula; null se ainda não existe. */
  async get(userId: string, target: WhiteboardTargetQueryDto) {
    const note = await this.prisma.whiteboardNote.findUnique({ where: this.where(userId, target) });
    return note ? this.view(note) : null;
  }

  async getById(userId: string, id: string) {
    const note = await this.prisma.whiteboardNote.findFirst({ where: { id, userId } });
    if (!note) throw new NotFoundException('Anotação não encontrada.');
    return this.view(note);
  }

  /** Anotações do aluno, mais recentes primeiro, sem o desenho. */
  async list(userId: string) {
    const notes = await this.prisma.whiteboardNote.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: LIST_LIMIT,
      select: {
        id: true, kind: true, questionId: true, attemptId: true, videoId: true, title: true, topicId: true, timestamps: true, updatedAt: true,
        question: { select: { subject: true, topic: true } },
        attempt: { select: { isCorrect: true, createdAt: true } },
      },
    });
    return notes.map((n) => ({
      id: n.id,
      kind: n.kind,
      questionId: n.questionId,
      videoId: n.videoId,
      title: n.title,
      topicId: n.topicId,
      subject: n.question?.subject ?? null,
      topic: n.question?.topic ?? null,
      attempt: n.attempt ? { id: n.attemptId, isCorrect: n.attempt.isCorrect, createdAt: n.attempt.createdAt.toISOString() } : null,
      momentCount: Array.isArray(n.timestamps) ? n.timestamps.length : 0,
      updatedAt: n.updatedAt.toISOString(),
    }));
  }

  /**
   * Grava o quadro. `baseVersion` é a versão que o app tinha: se outra aba
   * gravou antes, a resposta é 409 com a versão atual, e nada é perdido.
   */
  async save(userId: string, dto: SaveWhiteboardDto) {
    let scene;
    let timestamps: VideoMoment[];
    try {
      scene = cleanScene(dto.scene);
      timestamps = dto.kind === 'VIDEO' ? cleanTimestamps(dto.timestamps) : [];
    } catch (error) {
      if (error instanceof SceneError) throw new BadRequestException(error.message);
      throw error;
    }

    let title = dto.title?.trim() || 'Videoaula';
    let topicId = dto.topicId ?? null;
    if (dto.kind === 'QUESTION') {
      const question = await this.prisma.question.findUnique({ where: { id: dto.questionId! }, select: { workspaceId: true, topic: true, subject: true, topicId: true } });
      if (!question) throw new NotFoundException('Questão não encontrada.');
      await this.access.assertCanUse(userId, question.workspaceId);
      title = `${question.subject} · ${question.topic}`.slice(0, 200);
      topicId = question.topicId;
      if (dto.attemptId) {
        // Só a tentativa do próprio aluno nesta questão.
        const attempt = await this.prisma.questionAttempt.findFirst({ where: { id: dto.attemptId, userId, questionId: dto.questionId! }, select: { id: true } });
        if (!attempt) throw new BadRequestException('Tentativa inválida para esta questão.');
      }
    }

    const where = this.where(userId, dto);
    const current = await this.prisma.whiteboardNote.findUnique({ where, select: { id: true, version: true } });
    const data = {
      scene: scene as unknown as Prisma.InputJsonValue,
      timestamps: timestamps as unknown as Prisma.InputJsonValue,
      title,
      topicId,
      ...(dto.attemptId ? { attemptId: dto.attemptId } : {}),
    };

    if (!current) {
      if (dto.baseVersion !== 0) throw this.conflict(0);
      try {
        const created = await this.prisma.whiteboardNote.create({
          data: { userId, kind: dto.kind, questionId: dto.kind === 'QUESTION' ? dto.questionId! : null, videoId: dto.kind === 'VIDEO' ? dto.videoId! : null, ...data },
        });
        return this.view(created);
      } catch (error) {
        // Duas abas criando ao mesmo tempo: a segunda vê o conflito.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw this.conflict(1);
        throw error;
      }
    }

    if (current.version !== dto.baseVersion) throw this.conflict(current.version);
    // Atualiza só se a versão ainda é a mesma (corrida entre duas gravações).
    const updated = await this.prisma.whiteboardNote.updateMany({
      where: { id: current.id, userId, version: dto.baseVersion },
      data: { ...data, version: { increment: 1 } },
    });
    if (updated.count === 0) {
      const now = await this.prisma.whiteboardNote.findUnique({ where: { id: current.id }, select: { version: true } });
      throw this.conflict(now?.version ?? current.version);
    }
    return this.view((await this.prisma.whiteboardNote.findUnique({ where: { id: current.id } }))!);
  }

  async remove(userId: string, id: string) {
    const deleted = await this.prisma.whiteboardNote.deleteMany({ where: { id, userId } });
    if (!deleted.count) throw new NotFoundException('Anotação não encontrada.');
  }

  private conflict(version: number) {
    return new ConflictException({ statusCode: 409, message: 'Este quadro foi salvo em outra aba ou aparelho. Carregue a versão mais recente.', version });
  }

  private view(note: WhiteboardNote) {
    return {
      id: note.id,
      kind: note.kind,
      questionId: note.questionId,
      attemptId: note.attemptId,
      videoId: note.videoId,
      title: note.title,
      topicId: note.topicId,
      scene: note.scene,
      timestamps: note.timestamps,
      version: note.version,
      updatedAt: note.updatedAt.toISOString(),
    };
  }
}
