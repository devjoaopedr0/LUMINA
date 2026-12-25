import { Injectable } from '@nestjs/common';
import {
  Prisma,
  Question,
  QuestionDifficulty,
  QuestionAlternative,
  QuestionSourceType,
} from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

type Db = PrismaService | Prisma.TransactionClient;

/** Imagem da questão sem os bytes (eles saem por GET /questions/:id/assets/:assetId). */
export interface QuestionAssetInfo {
  id: string;
  alt: string;
  mimeType: string;
  /** FIGURE (figura do enunciado) ou ORIGINAL_PAGE (foto original da captura). */
  kind?: string;
}

/** Origem dentro do Banco Multibancas: edição → exame → banca, e a prova (fase e caderno). */
export interface QuestionProvenanceRelations {
  examRef?: {
    id: string;
    name: string;
    year: number | null;
    series: { id: string; name: string; examName: string; board: { id: string; name: string; shortName: string } } | null;
  } | null;
  examPaperQuestions?: {
    number: number;
    pageNumber: number;
    paper: {
      id: string;
      bookletName: string | null;
      bookletColor: string | null;
      language: string | null;
      phase: { name: string; application: { name: string } } | null;
    };
  }[];
}

/**
 * Questão com as alternativas em ordem de posição. Imagens, subitens e origem
 * vêm quando a consulta os inclui (QUESTION_DETAIL_INCLUDE); quem monta uma
 * questão à mão pode deixá-los de fora.
 */
export type QuestionWithAlternatives = Question & {
  alternatives: QuestionAlternative[];
  assets?: QuestionAssetInfo[];
  parts?: (Question & { alternatives: QuestionAlternative[]; assets?: QuestionAssetInfo[] })[];
  /** Questão-mãe do subitem, com o texto-base. */
  parent?: {
    id: string;
    stem: string;
    assets?: QuestionAssetInfo[];
    parts?: { stem: string; answerData: Prisma.JsonValue | null; alternatives: { text: string }[] }[];
  } | null;
} & QuestionProvenanceRelations;

export interface CreateQuestionData {
  workspaceId: string;
  createdBy: string | null;
  sourceType: QuestionSourceType;
  sourceName: string;
  sourceId: string | null;
  contentHash: string | null;
  subject: string;
  topic: string;
  difficulty: QuestionDifficulty;
  exam: string;
  year: number | null;
  examNumber: number | null;
  stem: string;
  explanation: string | null;
  imageUrl: string | null;
  subjectId?: string | null;
  topicId?: string | null;
  examId?: string | null;
  metadata?: Prisma.JsonValue | null;
  alternatives: { text: string; position: number; isCorrect: boolean; explanation?: string | null }[];
}

export interface FindManyOptions {
  skip: number;
  take: number;
  orderBy?: Prisma.QuestionOrderByWithRelationInput | Prisma.QuestionOrderByWithRelationInput[];
}

const ASSET_INFO = { select: { id: true, alt: true, mimeType: true, kind: true }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] } satisfies Prisma.QuestionAssetFindManyArgs;

const WITH_ALTERNATIVES = {
  alternatives: { orderBy: { position: 'asc' as const } },
} satisfies Prisma.QuestionInclude;

/** Detalhe completo: imagens, subitens publicados e a origem no Banco Multibancas. */
export const QUESTION_DETAIL_INCLUDE = {
  alternatives: { orderBy: { position: 'asc' as const } },
  assets: ASSET_INFO,
  // Os irmãos vêm só para saber quais imagens são da resposta deles.
  parent: {
    select: {
      id: true,
      stem: true,
      assets: ASSET_INFO,
      parts: { select: { stem: true, answerData: true, alternatives: { select: { text: true } } } },
    },
  },
  parts: {
    where: { status: { notIn: ['ARCHIVED' as const, 'REJECTED' as const] } },
    orderBy: { partLabel: 'asc' as const },
    include: { alternatives: { orderBy: { position: 'asc' as const } }, assets: ASSET_INFO },
  },
  examRef: {
    select: {
      id: true,
      name: true,
      year: true,
      series: { select: { id: true, name: true, examName: true, board: { select: { id: true, name: true, shortName: true } } } },
    },
  },
  examPaperQuestions: {
    take: 1,
    orderBy: { createdAt: 'asc' as const },
    select: {
      number: true,
      pageNumber: true,
      paper: { select: { id: true, bookletName: true, bookletColor: true, language: true, phase: { select: { name: true, application: { select: { name: true } } } } } },
    },
  },
} satisfies Prisma.QuestionInclude;

/**
 * Repository Pattern: isola todo acesso via Prisma às tabelas questions/
 * question_alternatives. Services dependem desta classe, nunca do
 * PrismaService diretamente para consultas de questões.
 */
@Injectable()
export class QuestionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string, db: Db = this.prisma): Promise<QuestionWithAlternatives | null> {
    return db.question.findUnique({
      where: { id },
      include: QUESTION_DETAIL_INCLUDE,
    });
  }

  create(data: CreateQuestionData, db: Db = this.prisma): Promise<QuestionWithAlternatives> {
    return db.question.create({
      data: {
        workspaceId: data.workspaceId,
        createdBy: data.createdBy,
        sourceType: data.sourceType,
        sourceName: data.sourceName,
        sourceId: data.sourceId,
        contentHash: data.contentHash,
        subject: data.subject,
        topic: data.topic,
        difficulty: data.difficulty,
        exam: data.exam,
        year: data.year,
        examNumber: data.examNumber,
        stem: data.stem,
        explanation: data.explanation,
        imageUrl: data.imageUrl,
        subjectId: data.subjectId ?? null,
        topicId: data.topicId ?? null,
        examId: data.examId ?? null,
        metadata: data.metadata ?? undefined,
        alternatives: { create: data.alternatives },
      },
      include: WITH_ALTERNATIVES,
    });
  }

  updateFields(
    id: string,
    data: Prisma.QuestionUpdateInput,
    db: Db = this.prisma,
  ): Promise<QuestionWithAlternatives> {
    return db.question.update({
      where: { id },
      data,
      include: WITH_ALTERNATIVES,
    });
  }

  delete(id: string, db: Db = this.prisma): Promise<Question> {
    return db.question.delete({ where: { id } });
  }

  count(where: Prisma.QuestionWhereInput, db: Db = this.prisma): Promise<number> {
    return db.question.count({ where });
  }

  findMany(
    where: Prisma.QuestionWhereInput,
    options: FindManyOptions,
    db: Db = this.prisma,
  ): Promise<QuestionWithAlternatives[]> {
    return db.question.findMany({
      where,
      skip: options.skip,
      take: options.take,
      orderBy: options.orderBy ?? { createdAt: 'desc' },
      include: WITH_ALTERNATIVES,
    });
  }

  /** Deduplicação por conteúdo normalizado (hash sha256) — pega questões
   * equivalentes mesmo de fontes diferentes, sem id oficial. */
  findByContentHash(
    workspaceId: string,
    contentHash: string,
    db: Db = this.prisma,
  ): Promise<Question | null> {
    return db.question.findFirst({
      where: { workspaceId, contentHash },
    });
  }

  /** Deduplicação pelo identificador oficial da fonte (sourceType+sourceId). */
  findBySourceKey(
    workspaceId: string,
    sourceType: QuestionSourceType,
    sourceId: string,
    db: Db = this.prisma,
  ): Promise<Question | null> {
    return db.question.findFirst({
      where: { workspaceId, sourceType, sourceId },
    });
  }

  deleteAlternatives(questionId: string, db: Db = this.prisma): Promise<Prisma.BatchPayload> {
    return db.questionAlternative.deleteMany({ where: { questionId } });
  }

  createAlternatives(
    questionId: string,
    alternatives: { text: string; position: number; isCorrect: boolean; explanation?: string | null }[],
    db: Db = this.prisma,
  ): Promise<Prisma.BatchPayload> {
    return db.questionAlternative.createMany({
      data: alternatives.map((alternative) => ({ ...alternative, questionId })),
    });
  }
}
