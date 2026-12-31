import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma, QuestionStatus } from '@prisma/client';
import { formatView, typeLabel } from './question-view';
import { PUBLISHED_QUESTION } from './question-visibility';
import { INEP_PREFIX } from './exam-paper-import.service';
import { examPaperAnswerKeys, examPaperPdfUrl } from './exam-paper-sources';
import { StorageService } from '../storage/storage.service';
import { PrismaService } from '../database/prisma.service';
import { QuestionAccessService } from './question-access.service';
import { QuestionsRepository } from './questions.repository';
import { SubjectsRepository } from './subjects.repository';
import { ExamsRepository } from './exams.repository';
import { QueryQuestionsDto } from './dto/query-questions.dto';
import {
  PaginatedExamsDto,
  SubjectResponseDto,
  SubjectWithTopicsDto,
} from './dto/catalog-response.dto';
import { PaginatedQuestionsDto } from './dto/question-response.dto';

/** Página da prova importada de PDF, no armazenamento privado (docs/IMPORTACAO_PROVAS.md). */
const STORAGE_PREFIX = 'storage:';

/**
 * Catálogo de classificação do banco de questões: disciplinas, assuntos e
 * provas. Os endpoints são públicos para usuários autenticados (qualquer
 * membro pode navegar o catálogo; o conteúdo das questões é que respeita o
 * acesso por workspace).
 */
export interface ExamCoverageDto {
  exam: string;
  questions: number;
  /** Do mais recente para o mais antigo. */
  years: number[];
}

/** Junta as linhas (prova, ano, quantidade) por prova; nome sem espaços nas pontas e sem diferenciar maiúsculas. */
export function summarizeCoverage(rows: { exam: string | null; year: number | null; count: number }[]): ExamCoverageDto[] {
  const byExam = new Map<string, ExamCoverageDto>();
  for (const row of rows) {
    const name = row.exam?.trim();
    if (!name) continue;
    const key = name.toLocaleUpperCase('pt-BR');
    const item = byExam.get(key) ?? { exam: name, questions: 0, years: [] };
    item.questions += row.count;
    if (row.year && !item.years.includes(row.year)) item.years.push(row.year);
    byExam.set(key, item);
  }
  return [...byExam.values()]
    .map((item) => ({ ...item, years: item.years.sort((a, b) => b - a) }))
    .sort((a, b) => b.questions - a.questions || a.exam.localeCompare(b.exam, 'pt-BR'));
}

export interface TopicIncidenceDto {
  exam: string;
  /** Questões publicadas da prova com assunto cadastrado (a base das contas). */
  questions: number;
  /** Anos com questões, do mais recente para o mais antigo. */
  years: number[];
  /** Do assunto com mais questões para o com menos. */
  topics: { topicId: string; topic: string; subjectId: string; subject: string; questions: number; years: number[] }[];
}

/** Junta as linhas (assunto, ano, quantidade) por assunto. Linha sem assunto conhecido fica de fora. */
export function summarizeIncidence(
  exam: string,
  rows: { topicId: string | null; year: number | null; count: number }[],
  topics: { id: string; name: string; subject: { id: string; name: string } }[],
): TopicIncidenceDto {
  const known = new Map(topics.map((topic) => [topic.id, topic]));
  const byTopic = new Map<string, TopicIncidenceDto['topics'][number]>();
  const years = new Set<number>();
  let questions = 0;
  for (const row of rows) {
    const topic = row.topicId ? known.get(row.topicId) : undefined;
    if (!topic) continue;
    const item = byTopic.get(topic.id) ?? {
      topicId: topic.id, topic: topic.name, subjectId: topic.subject.id, subject: topic.subject.name, questions: 0, years: [],
    };
    item.questions += row.count;
    questions += row.count;
    if (row.year) {
      years.add(row.year);
      if (!item.years.includes(row.year)) item.years.push(row.year);
    }
    byTopic.set(topic.id, item);
  }
  return {
    exam,
    questions,
    years: [...years].sort((a, b) => b - a),
    topics: [...byTopic.values()]
      .map((item) => ({ ...item, years: item.years.sort((a, b) => b - a) }))
      .sort((a, b) => b.questions - a.questions || b.years.length - a.years.length || a.topic.localeCompare(b.topic, 'pt-BR')),
  };
}

@Injectable()
export class QuestionCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly questionAccessService: QuestionAccessService,
    private readonly subjectsRepository: SubjectsRepository,
    private readonly examsRepository: ExamsRepository,
    private readonly questionsRepository: QuestionsRepository,
    @Optional() private readonly storage?: StorageService,
  ) {}

  async listSubjects(userId: string): Promise<SubjectResponseDto[]> {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    return this.subjectsRepository.findAll();
  }

  async listSubjectTopics(userId: string, subjectId: string): Promise<SubjectWithTopicsDto> {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    const subject = await this.subjectsRepository.findById(subjectId);
    if (!subject) throw new NotFoundException('Disciplina não encontrada.');

    const topics = await this.subjectsRepository.findTopicsBySubjectId(subjectId);
    return { ...subject, topics };
  }

  async getSubject(userId: string, subjectId: string): Promise<SubjectResponseDto> {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    const subject = await this.subjectsRepository.findById(subjectId);
    if (!subject) throw new NotFoundException('Disciplina não encontrada.');
    return subject;
  }

  async listExams(userId: string, page: number, limit: number): Promise<PaginatedExamsDto> {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    const [total, items] = await Promise.all([
      this.examsRepository.count(),
      this.examsRepository.findAll({ skip: (page - 1) * limit, take: limit }),
    ]);

    return { items, total, page, totalPages: Math.ceil(total / limit), limit };
  }

  /**
   * Provas que já têm questões publicadas, com os anos e quantas há. É o que o
   * filtro do banco e as trilhas mostram: uma prova nova aparece sozinha assim
   * que a primeira questão dela é publicada (docs/VESTIBULARES_PROXIMOS.md).
   */
  async examCoverage(): Promise<ExamCoverageDto[]> {
    const rows = await this.prisma.question.groupBy({
      by: ['exam', 'year'],
      where: { status: 'PUBLISHED', parentId: null, NOT: { exam: '' } },
      _count: { _all: true },
    });
    return summarizeCoverage(rows.map((r) => ({ exam: r.exam, year: r.year, count: r._count._all })));
  }

  /**
   * O que mais cai numa prova: quantas questões publicadas dela há em cada
   * assunto e em quantos anos. É contagem do nosso banco, não previsão.
   */
  async topicIncidence(exam: string): Promise<TopicIncidenceDto> {
    const name = exam.trim();
    const rows = await this.prisma.question.groupBy({
      by: ['topicId', 'year'],
      where: { ...PUBLISHED_QUESTION, exam: { equals: name, mode: 'insensitive' }, topicId: { not: null } },
      _count: { _all: true },
    });
    const ids = unique(rows.map((row) => row.topicId).filter((id): id is string => Boolean(id)));
    const topics = ids.length
      ? await this.prisma.topic.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, subject: { select: { id: true, name: true } } },
        })
      : [];
    return summarizeIncidence(name, rows.map((r) => ({ topicId: r.topicId, year: r.year, count: r._count._all })), topics);
  }

  /** Questões de uma prova específica (reaproveita a listagem de questões,
   * com paginação). Considera o banco central público e o workspace pessoal. */
  async listExamQuestions(
    userId: string,
    examId: string,
    query: QueryQuestionsDto,
  ): Promise<PaginatedQuestionsDto> {
    const [personal, bank] = await Promise.all([
      this.questionAccessService.getPersonalWorkspace(userId),
      this.questionAccessService.getBankWorkspace(),
    ]);
    const workspaceIds = unique(
      [personal?.id, bank?.id].filter((id): id is string => Boolean(id)),
    );
    const exam = await this.examsRepository.findById(examId);
    if (!exam) throw new NotFoundException('Prova não encontrada.');

    const canManageBank = bank ? await this.questionAccessService.hasManagePermission(userId, bank.id) : false;
    const where: Prisma.QuestionWhereInput = {
      workspaceId: { in: workspaceIds },
      examId,
      parentId: null,
      // Fora de PUBLISHED, só quem gerencia o banco (ou o dono, no pessoal).
      ...(canManageBank ? {} : { OR: [{ status: QuestionStatus.PUBLISHED }, ...(personal ? [{ workspaceId: personal.id }] : [])] }),
      ...(query.difficulty ? { difficulty: query.difficulty } : {}),
      ...(query.subjectId ? { subjectId: query.subjectId } : {}),
      ...(query.topicId ? { topicId: query.topicId } : {}),
      ...(query.sourceType ? { sourceType: query.sourceType } : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const orderBy = resolveExamSort(query.sort);

    const [total, items] = await Promise.all([
      this.questionsRepository.count(where),
      this.questionsRepository.findMany(where, {
        skip: (page - 1) * limit,
        take: limit,
        orderBy,
      }),
    ]);

    return {
      items: items.map((question) => ({
        id: question.id,
        type: question.type,
        typeLabel: typeLabel(question.type),
        status: question.status,
        answerStatus: question.answerStatus,
        format: formatView(question.type, question.answerData),
        sourceType: question.sourceType,
        sourceName: question.sourceName,
        sourceId: question.sourceId,
        subject: question.subject,
        topic: question.topic,
        subjectId: question.subjectId,
        topicId: question.topicId,
        examId: question.examId,
        difficulty: question.difficulty,
        exam: question.exam,
        year: question.year,
        examNumber: question.examNumber,
        stem: question.stem,
        explanation: question.explanation,
        imageUrl: question.imageUrl,
        canManage:
          question.workspaceId === personal?.id ||
          (question.workspaceId === bank?.id && canManageBank),
        alternatives: question.alternatives.map((alternative) => ({
          id: alternative.id,
          text: alternative.text,
          position: alternative.position,
        })),
        createdAt: question.createdAt,
        updatedAt: question.updatedAt,
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      limit,
    };
  }

  /** Provas antigas completas (PDF/páginas/gabarito) — item 19. Só as
   * publicadas aparecem para o aluno; rascunho/arquivada não têm fluxo de
   * autoria ainda (nenhuma tela de edição existe), então por ora ficam
   * simplesmente fora da listagem em vez de meio-visíveis. */
  async listExamPapers(userId: string) {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    const papers = await this.prisma.examPaper.findMany({
      where: { status: 'PUBLISHED' },
      select: EXAM_PAPER_SELECT,
      orderBy: [{ year: 'desc' }, { edition: 'asc' }],
    });
    return papers.map(toExamPaperView);
  }

  async getExamPaper(userId: string, paperId: string) {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    const paper = await this.prisma.examPaper.findFirst({
      where: { id: paperId, status: 'PUBLISHED' },
      select: EXAM_PAPER_SELECT,
    });
    if (!paper) throw new NotFoundException('Prova não encontrada.');
    return toExamPaperView(paper);
  }

  async getExamPaperPages(userId: string, paperId: string) {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    await this.assertPublishedExamPaper(paperId);
    const pages = await this.prisma.examPaperPage.findMany({
      where: { paperId },
      orderBy: { pageNumber: 'asc' },
      // A leitura da importação (docs/IMPORTACAO_PROVAS.md) é da equipe.
      omit: { readJson: true, readError: true, readStatus: true, readAt: true },
    });
    // Página guardada no armazenamento privado: o app busca pela rota autenticada.
    return pages.map((page) =>
      page.imageUrl.startsWith(STORAGE_PREFIX) ? { ...page, imageUrl: `/exam-papers/${paperId}/pages/${page.pageNumber}/image` } : page,
    );
  }

  /** Imagem de uma página importada de PDF (armazenamento privado), de prova publicada. */
  async getExamPaperPageImage(userId: string, paperId: string, pageNumber: number): Promise<Buffer> {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    await this.assertPublishedExamPaper(paperId);
    const page = await this.prisma.examPaperPage.findUnique({ where: { paperId_pageNumber: { paperId, pageNumber } }, select: { imageUrl: true } });
    if (!page?.imageUrl.startsWith(STORAGE_PREFIX) || !this.storage) throw new NotFoundException('Página não encontrada.');
    return this.storage.get(page.imageUrl.slice(STORAGE_PREFIX.length));
  }

  async getExamPaperQuestions(userId: string, paperId: string) {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    await this.assertPublishedExamPaper(paperId);
    const rows = await this.prisma.examPaperQuestion.findMany({
      // Anulada ou ainda em rascunho não abre para o aluno: fica fora da lista.
      where: { paperId, question: { status: 'PUBLISHED' } },
      include: { question: { select: { subject: true } } },
      orderBy: { number: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      // Leva ao banco de questões (resolver a questão direto da prova).
      questionId: row.questionId,
      number: row.number,
      pageNumber: row.pageNumber,
      boundsJson: row.boundsJson,
      area: row.area,
      subject: row.question.subject,
    }));
  }

  private async assertPublishedExamPaper(paperId: string): Promise<void> {
    const paper = await this.prisma.examPaper.findUnique({ where: { id: paperId } });
    if (!paper || paper.status !== 'PUBLISHED') {
      throw new NotFoundException('Prova não encontrada.');
    }
  }

  /** Quantas questões a edição comparada repete da edição base. Só faz
   * sentido dentro do mesmo vestibular: ENEM 2023 x FUVEST 2023 não tem
   * nenhuma relação, e o número misleadaria o aluno. */
  async compareExamPapers(userId: string, baseId: string, compareId: string) {
    await this.questionAccessService.getPersonalWorkspaceOrThrow(userId);
    if (baseId === compareId) throw new BadRequestException('Escolha duas edições diferentes.');

    const [base, compare] = await Promise.all([
      this.prisma.examPaper.findFirst({ where: { id: baseId, status: 'PUBLISHED' } }),
      this.prisma.examPaper.findFirst({ where: { id: compareId, status: 'PUBLISHED' } }),
    ]);
    if (!base || !compare) throw new NotFoundException('Prova não encontrada.');
    // ENEM 2023 e ENEM 2024 são registros diferentes de Exam (um por ano):
    // o que define "o mesmo vestibular" é o nome.
    const exams = await this.prisma.exam.findMany({ where: { id: { in: [base.examId, compare.examId] } }, select: { id: true, name: true } });
    const nameOf = (id: string) => exams.find((exam) => exam.id === id)?.name.trim().toLowerCase();
    if (base.examId !== compare.examId && nameOf(base.examId) !== nameOf(compare.examId)) {
      throw new BadRequestException('Só é possível comparar edições do mesmo vestibular.');
    }

    const [baseRows, compareRows] = await Promise.all([
      this.prisma.examPaperQuestion.findMany({ where: { paperId: baseId }, select: { questionId: true } }),
      this.prisma.examPaperQuestion.findMany({ where: { paperId: compareId }, select: { questionId: true } }),
    ]);
    const baseIds = new Set(baseRows.map((row) => row.questionId));
    const compareIds = new Set(compareRows.map((row) => row.questionId));
    const repeated = [...compareIds].filter((questionId) => baseIds.has(questionId)).length;
    const union = new Set([...baseIds, ...compareIds]).size;
    return {
      base: { id: base.id, year: base.year },
      compare: { id: compare.id, year: compare.year },
      repeatedCount: repeated,
      newCount: compareIds.size - repeated,
      similarityScore: union === 0 ? 0 : Math.round((repeated / union) * 100),
    };
  }
}

const EXAM_PAPER_SELECT = {
  id: true,
  examId: true,
  exam: { select: { id: true, name: true } },
  year: true,
  edition: true,
  bookletName: true,
  bookletColor: true,
  language: true,
  pdfUrl: true,
  metadataJson: true,
  gabaritoJson: true,
  status: true,
} satisfies Prisma.ExamPaperSelect;

/**
 * O que o aluno recebe de uma prova. O gabarito vira só um "tem ou não tem", e
 * dos metadados saem os dados internos da importação (quem importou, arquivo).
 */
function toExamPaperView({ gabaritoJson, metadataJson, ...paper }: Prisma.ExamPaperGetPayload<{ select: typeof EXAM_PAPER_SELECT }>) {
  const meta = (metadataJson ?? {}) as { totalPages?: unknown; day?: unknown; gabaritoUrl?: unknown };
  const pdfUrl = examPaperPdfUrl(paper.pdfUrl);
  return {
    ...paper,
    pdfUrl,
    answerKeys: examPaperAnswerKeys(paper.pdfUrl, meta.gabaritoUrl),
    hasAnswerKey: gabaritoJson !== null,
    totalPages: typeof meta.totalPages === 'number' ? meta.totalPages : null,
    day: typeof meta.day === 'number' ? meta.day : null,
    // O visualizador embutido só serve PDFs do INEP; os demais abrem no site de origem.
    embeddedPdf: !!pdfUrl?.startsWith(INEP_PREFIX),
  };
}

/** Remove valores duplicados, preservando a ordem. */
function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

/** Ordenação padrão de questões de uma prova: por ano (decrescente) e número
 * na prova (crescente), a menos que o usuário peça uma ordenação explícita. */
function resolveExamSort(
  sort: QueryQuestionsDto['sort'],
): { year: 'desc' | 'asc'; examNumber: 'asc' | 'desc' } {
  switch (sort) {
    case 'year_asc':
      return { year: 'asc', examNumber: 'asc' };
    case 'year_desc':
    default:
      return { year: 'desc', examNumber: 'asc' };
  }
}
