import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { TeacherAnalyticsService } from '../institutional-analytics/teacher-analytics.service';
import { ReportsService } from './reports.service';
import {
  MAX_CLASSES_COMPARED,
  accuracyBy,
  comparableAccuracy,
  competencyEvolution,
  delta,
  keyedEvolution,
  overallTrend,
  perActive,
  simulationSequence,
  subjectMatrix,
  weeklySeries,
} from './compare-rules';

const DAY_MS = 24 * 3600_000;
/** Semanas no gráfico de progresso. */
const SERIES_WEEKS = 12;
/** Últimos simulados comparados em sequência. */
const MAX_SIMULATIONS = 12;
const MAX_TOPICS = 30;

const displayName = (u: { email: string; profile: { firstName: string | null; lastName: string | null } | null }) =>
  [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(' ') || u.email;

/**
 * Comparação de desempenho (Fase 3, item 43): turmas entre si e com o
 * período anterior (só agregados); o aluno, só com o próprio histórico.
 */
@Injectable()
export class ComparisonService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
    private readonly analytics: TeacherAnalyticsService,
  ) {}

  /** Turmas lado a lado, cada uma comparada com o próprio período anterior. */
  async compareClasses(userId: string, classIds: string[], days: number, now = new Date()) {
    const ids = [...new Set(classIds)];
    if (ids.length < 1 || ids.length > MAX_CLASSES_COMPARED) throw new BadRequestException(`Escolha de 1 a ${MAX_CLASSES_COMPARED} turmas.`);
    const scope = await this.reports.scope(userId);
    const allowed = new Map([...scope.teacherClasses, ...scope.institutionClasses].map((c) => [c.id, c.name]));
    for (const id of ids) if (!allowed.has(id)) throw new NotFoundException('Turma não encontrada entre as suas.');
    const previousNow = new Date(now.getTime() - days * DAY_MS);

    const rows = await Promise.all(ids.map(async (id) => {
      const [cur, prev] = await Promise.all([
        this.analytics.analyticsForClasses({ id }, days, now),
        this.analytics.analyticsForClasses({ id }, days, previousNow),
      ]);
      const c = cur.classes[0];
      const p = prev.classes[0];
      const metrics = (k: typeof c | undefined) => ({
        accuracy: k ? comparableAccuracy(k.accuracy, k.answerCount) : null,
        participationRate: k ? k.participationRate : null,
        minutesPerActive: k ? perActive(k.studyMinutes, k.activeStudentCount) : null,
        submissions: k ? k.submissionCount : null,
        studentsAtRisk: k ? k.studentsAtRisk : null,
      });
      const now_ = metrics(c);
      const before = metrics(p);
      return {
        id,
        name: c?.name ?? allowed.get(id)!,
        studentCount: c?.studentCount ?? 0,
        activeStudentCount: c?.activeStudentCount ?? 0,
        answers: c?.answerCount ?? 0,
        accuracy: delta(now_.accuracy, before.accuracy),
        participationRate: delta(now_.participationRate, before.participationRate),
        minutesPerActive: delta(now_.minutesPerActive, before.minutesPerActive, 5),
        submissions: delta(now_.submissions, before.submissions),
        // Em risco: menos é melhor; a tela inverte a cor.
        studentsAtRisk: delta(now_.studentsAtRisk, before.studentsAtRisk),
        subjects: cur.subjects,
      };
    }));

    return {
      period: { days, from: new Date(now.getTime() - days * DAY_MS).toISOString(), to: now.toISOString(), previousFrom: new Date(previousNow.getTime() - days * DAY_MS).toISOString() },
      classes: rows.map(({ subjects, ...r }) => r),
      subjects: subjectMatrix(rows.map((r) => ({ classId: r.id, subjects: r.subjects }))),
    };
  }

  /**
   * Evolução individual: o aluno só com o próprio histórico. Período atual ×
   * anterior (mesmo tamanho), por matéria, assunto e competência da redação,
   * simulados em sequência e acerto semana a semana. Nenhum dado de colega
   * nem média de turma entra aqui.
   */
  async studentEvolution(viewerId: string, studentId: string, days: number, now = new Date()) {
    await this.reports.assertCanSeeStudent(viewerId, studentId);
    const currentFrom = new Date(now.getTime() - days * DAY_MS);
    const previousFrom = new Date(now.getTime() - 2 * days * DAY_MS);
    const seriesFrom = new Date(now.getTime() - SERIES_WEEKS * 7 * DAY_MS);
    const attemptsFrom = previousFrom < seriesFrom ? previousFrom : seriesFrom;

    const [student, attempts, submissions, studyCurrent, studyPrevious, essays] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: studentId }, select: { email: true, profile: { select: { firstName: true, lastName: true } } } }),
      this.prisma.questionAttempt.findMany({
        where: { userId: studentId, createdAt: { gte: attemptsFrom, lt: now } },
        select: { isCorrect: true, createdAt: true, question: { select: { subject: true, topic: true, topicId: true } } },
      }),
      this.prisma.simulationSubmission.findMany({
        where: { userId: studentId, submittedAt: { lt: now } },
        select: { id: true, correct: true, total: true, submittedAt: true, simulation: { select: { title: true } } },
        orderBy: { submittedAt: 'desc' },
        take: MAX_SIMULATIONS,
      }),
      this.prisma.studyTimeLog.aggregate({ where: { userId: studentId, startTime: { gte: currentFrom, lt: now } }, _sum: { durationMinutes: true } }),
      this.prisma.studyTimeLog.aggregate({ where: { userId: studentId, startTime: { gte: previousFrom, lt: currentFrom } }, _sum: { durationMinutes: true } }),
      this.prisma.essay.findMany({
        where: { userId: studentId, updatedAt: { gte: previousFrom, lt: now }, correction: { status: 'COMPLETED' } },
        select: { updatedAt: true, correction: { select: { totalScore: true, competenciesJson: true } } },
      }),
    ]);
    if (!student) throw new NotFoundException('Aluno não encontrado.');

    const inCurrent = (d: Date) => d >= currentFrom;
    const inPrevious = (d: Date) => d >= previousFrom && d < currentFrom;
    const cur = attempts.filter((a) => inCurrent(a.createdAt));
    const prev = attempts.filter((a) => inPrevious(a.createdAt));
    const accuracyOf = (rows: { isCorrect: boolean }[]) => (rows.length ? Math.round((rows.filter((r) => r.isCorrect).length / rows.length) * 1000) / 10 : null);

    const subjectKey = (a: (typeof attempts)[number]) => ({ key: a.question.subject, label: a.question.subject });
    const topicKey = (a: (typeof attempts)[number]) =>
      a.question.topic ? { key: a.question.topicId ?? `${a.question.subject}|${a.question.topic}`, label: a.question.topic, subject: a.question.subject } : null;

    const subsCur = submissions.filter((s) => inCurrent(s.submittedAt));
    const subsPrev = submissions.filter((s) => inPrevious(s.submittedAt));
    const simAccuracy = (rows: typeof submissions) => {
      const total = rows.reduce((n, r) => n + r.total, 0);
      return { answers: total, accuracy: total ? Math.round((rows.reduce((n, r) => n + r.correct, 0) / total) * 1000) / 10 : null };
    };
    const simCur = simAccuracy(subsCur);
    const simPrev = simAccuracy(subsPrev);

    const essaysCur = essays.filter((e) => inCurrent(e.updatedAt));
    const essaysPrev = essays.filter((e) => inPrevious(e.updatedAt));
    const essayAverage = (rows: typeof essays) => (rows.length ? Math.round(rows.reduce((n, e) => n + e.correction!.totalScore, 0) / rows.length) : null);
    const competencies = (rows: typeof essays) => rows.map((e) => (e.correction!.competenciesJson ?? {}) as Record<string, unknown>);

    const questionAccuracy = delta(comparableAccuracy(accuracyOf(cur), cur.length), comparableAccuracy(accuracyOf(prev), prev.length));
    const simulationAccuracy = delta(comparableAccuracy(simCur.accuracy, simCur.answers), comparableAccuracy(simPrev.accuracy, simPrev.answers));

    return {
      student: { id: studentId, name: displayName(student) },
      period: { days, from: currentFrom.toISOString(), to: now.toISOString(), previousFrom: previousFrom.toISOString() },
      overall: overallTrend(questionAccuracy, simulationAccuracy),
      self: {
        questionAccuracy,
        questionsAnswered: delta(cur.length, prev.length),
        simulationAccuracy,
        studyMinutes: delta(studyCurrent._sum.durationMinutes ?? 0, studyPrevious._sum.durationMinutes ?? 0, 5),
        essayAverage: delta(essayAverage(essaysCur), essayAverage(essaysPrev), 10),
      },
      subjects: keyedEvolution(accuracyBy(cur, subjectKey), accuracyBy(prev, subjectKey)),
      topics: keyedEvolution(accuracyBy(cur, topicKey), accuracyBy(prev, topicKey), 3).slice(0, MAX_TOPICS),
      competencies: essaysCur.length || essaysPrev.length ? competencyEvolution(competencies(essaysCur), competencies(essaysPrev)) : [],
      simulations: simulationSequence(submissions.map((s) => ({ id: s.id, title: s.simulation.title, submittedAt: s.submittedAt, correct: s.correct, total: s.total }))),
      weekly: weeklySeries(attempts.map((a) => ({ at: a.createdAt, isCorrect: a.isCorrect })), SERIES_WEEKS, now),
    };
  }
}
