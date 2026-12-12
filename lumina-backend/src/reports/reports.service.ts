import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { TeacherAnalyticsService } from '../institutional-analytics/teacher-analytics.service';
import type { TeacherAnalyticsResult } from '../institutional-analytics/teacher-analytics';
import {
  pct,
  periodName,
  planCounts,
  previousMonthWindow,
  rollingWindow,
  subjectRows,
  type ReportType,
  type ReportWindow,
} from './report-build';
import { CreateSnapshotDto } from './reports.dto';

const MAX_SUBJECT_CLASSES = 30;
const MAX_MONTHLY_CLASSES = 20;

interface Scope {
  userId: string;
  teacherClasses: { id: string; name: string }[];
  institution: { workspaceId: string; name: string; role: 'COORDINATOR' | 'DIRECTOR' } | null;
  institutionClasses: { id: string; name: string }[];
}

/**
 * Relatórios pedagógicos (item 59): de turma, de matéria e institucional, por janela de dias ou mês civil. Salvos como
 * ReportSnapshot quando alguém pede, e o mensal de cada turma (e o
 * institucional) é gerado no primeiro acesso do mês seguinte.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: TeacherAnalyticsService,
  ) {}

  /** O que o usuário pode consultar. */
  async scope(userId: string): Promise<Scope> {
    const [user, teaching] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { accountType: true } }),
      this.prisma.class.findMany({ where: { archived: false, teachers: { some: { userId } } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ]);
    let institution: Scope['institution'] = null;
    let institutionClasses: Scope['institutionClasses'] = [];
    if (user?.accountType === 'COORDINATOR' || user?.accountType === 'DIRECTOR') {
      const membership = await this.prisma.workspaceMember.findFirst({
        where: { userId, status: 'ACTIVE', workspace: { type: 'INSTITUTION' } },
        select: { workspace: { select: { id: true, name: true } } },
        orderBy: { joinedAt: 'asc' },
      });
      if (membership) {
        institution = { workspaceId: membership.workspace.id, name: membership.workspace.name, role: user.accountType };
        institutionClasses = await this.prisma.class.findMany({
          where: { workspaceId: membership.workspace.id, archived: false },
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
        });
      }
    }
    return { userId, teacherClasses: teaching, institution, institutionClasses };
  }

  private allClasses(scope: Scope) {
    const map = new Map([...scope.teacherClasses, ...scope.institutionClasses].map((c) => [c.id, c]));
    return [...map.values()];
  }

  private assertClass(scope: Scope, classId: string) {
    if (!this.allClasses(scope).some((c) => c.id === classId)) throw new NotFoundException('Turma não encontrada.');
  }

  /** O próprio aluno, ou professor/coordenação/direção de uma turma dele; senão 404. */
  async assertCanSeeStudent(viewerId: string, studentId: string) {
    await this.assertStudent(await this.scope(viewerId), studentId);
  }

  private async assertStudent(scope: Scope, studentId: string) {
    if (studentId === scope.userId) return;
    const classIds = this.allClasses(scope).map((c) => c.id);
    const member = classIds.length ? await this.prisma.classMember.count({ where: { userId: studentId, classId: { in: classIds } } }) : 0;
    if (!member) throw new NotFoundException('Aluno não encontrado nas suas turmas.');
  }

  // ------------------------------------------------------------------ turma

  async classReport(userId: string, classId: string, window: ReportWindow, scope?: Scope) {
    const s = scope ?? (await this.scope(userId));
    this.assertClass(s, classId);
    const data = await this.analytics.analyticsForClasses({ id: classId }, window.days, window.now);
    const klass = data.classes[0];
    const studentIds = klass?.students.map((st) => st.id) ?? [];
    const [plans, openAlerts] = await Promise.all([
      studentIds.length ? this.prisma.levelingPlan.findMany({ where: { studentId: { in: studentIds }, createdAt: { lt: window.now } }, select: { status: true } }) : [],
      this.prisma.pedagogicalAlert.count({ where: { classId, status: { in: ['OPEN', 'ACKNOWLEDGED'] } } }),
    ]);
    return {
      type: 'CLASS' as const,
      title: `Turma ${klass?.name ?? ''}`.trim(),
      period: this.period(window),
      summary: data.summary,
      class: klass ?? null,
      subjects: data.subjects,
      difficultQuestions: data.questions.filter((q) => q.attempts >= 3 && q.accuracy !== null && q.accuracy < 60).slice(0, 10),
      evolution: data.evolution,
      signals: data.signals.slice(0, 15),
      levelingPlans: planCounts(plans),
      openAlerts,
    };
  }

  // ---------------------------------------------------------------- matéria

  async subjectReport(userId: string, subject: string, window: ReportWindow, classId?: string) {
    const s = await this.scope(userId);
    const classes = classId ? (this.assertClass(s, classId), this.allClasses(s).filter((c) => c.id === classId)) : this.allClasses(s);
    if (!classes.length) throw new ForbiddenException('Relatório de matéria é para professores, coordenação e direção.');
    const perClass: TeacherAnalyticsResult[] = [];
    for (const c of classes.slice(0, MAX_SUBJECT_CLASSES)) perClass.push(await this.analytics.analyticsForClasses({ id: c.id }, window.days, window.now));
    const rows = subjectRows(perClass, subject);
    const total = rows.reduce((a, r) => ({ attempts: a.attempts + r.attempts, correct: a.correct + r.correctCount }), { attempts: 0, correct: 0 });
    const norm = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const questions = perClass
      .flatMap((r) => r.questions)
      .filter((q) => norm(q.subject) === norm(subject) && q.attempts >= 3 && q.accuracy !== null)
      .sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0))
      .slice(0, 10);
    return {
      type: 'SUBJECT' as const,
      title: `${subject}${classId ? ` · ${classes[0].name}` : ''}`,
      period: this.period(window),
      subject,
      attempts: total.attempts,
      accuracy: pct(total.correct, total.attempts),
      classes: rows,
      hardestQuestions: questions,
      truncated: classes.length > MAX_SUBJECT_CLASSES,
    };
  }

  // ---------------------------------------------------------- institucional

  async institutionReport(userId: string, window: ReportWindow, scope?: Scope) {
    const s = scope ?? (await this.scope(userId));
    if (!s.institution) throw new ForbiddenException('Relatório institucional é para coordenação e direção.');
    const data = await this.analytics.analyticsForClasses({ workspaceId: s.institution.workspaceId, archived: false }, window.days, window.now);
    const studentIds = [...new Set(data.classes.flatMap((c) => c.students.map((st) => st.id)))];
    const plans = studentIds.length ? await this.prisma.levelingPlan.findMany({ where: { studentId: { in: studentIds }, createdAt: { lt: window.now } }, select: { status: true } }) : [];
    const bySeverity = { HIGH: 0, MEDIUM: 0, LOW: 0 } as Record<string, number>;
    for (const sig of data.signals) bySeverity[sig.severity] = (bySeverity[sig.severity] ?? 0) + 1;
    return {
      type: 'INSTITUTION' as const,
      title: s.institution.name,
      period: this.period(window),
      summary: data.summary,
      classes: data.classes.map((c) => ({
        id: c.id,
        name: c.name,
        studentCount: c.studentCount,
        activeStudentCount: c.activeStudentCount,
        participationRate: c.participationRate,
        accuracy: c.accuracy,
        studyMinutes: c.studyMinutes,
        studentsAtRisk: c.studentsAtRisk,
      })),
      subjects: data.subjects,
      signalsBySeverity: bySeverity,
      levelingPlans: planCounts(plans),
    };
  }

  // -------------------------------------------------------------- salvos

  private period(window: ReportWindow) {
    return { from: window.from.toISOString(), to: window.now.toISOString(), days: window.days, label: window.label, name: periodName(window.label) };
  }

  private async build(userId: string, type: ReportType, scopeId: string, window: ReportWindow, subject?: string, scope?: Scope) {
    switch (type) {
      case 'CLASS':
        return this.classReport(userId, scopeId, window, scope);
      case 'SUBJECT':
        if (!subject) throw new BadRequestException('Informe a matéria.');
        return this.subjectReport(userId, subject, window, scopeId === 'all' ? undefined : scopeId);
      case 'INSTITUTION':
        return this.institutionReport(userId, window, scope);
    }
  }

  private async save(userId: string, type: ReportType, scopeKey: string, window: ReportWindow, data: { title: string }, automatic: boolean) {
    return this.prisma.reportSnapshot.upsert({
      where: { requestedById_type_scopeKey_periodLabel: { requestedById: userId, type, scopeKey, periodLabel: window.label } },
      update: { data: data as unknown as Prisma.InputJsonValue, title: data.title },
      create: { requestedById: userId, type, scopeKey, title: data.title, periodLabel: window.label, from: window.from, to: window.now, automatic, data: data as unknown as Prisma.InputJsonValue },
      select: { id: true, type: true, title: true, periodLabel: true, automatic: true, createdAt: true },
    });
  }

  async createSnapshot(userId: string, dto: CreateSnapshotDto, now: Date = new Date()) {
    const window = dto.month ? previousMonthWindow(now) : rollingWindow(dto.days ?? 30, now);
    const scopeId = dto.scopeId;
    const data = await this.build(userId, dto.type, scopeId, window, dto.subject);
    const scopeKey = dto.type === 'SUBJECT' ? `${dto.subject}|${scopeId}` : scopeId;
    return this.save(userId, dto.type, scopeKey, window, data, false);
  }

  /**
   * Relatórios periódicos: no primeiro acesso de cada mês, gera o do mês
   * anterior para cada turma do professor (e o institucional para
   * coordenação e direção). Não refaz o que já existe.
   */
  async ensureMonthly(userId: string, now: Date = new Date()) {
    const scope = await this.scope(userId);
    const window = previousMonthWindow(now);
    const existing = await this.prisma.reportSnapshot.findMany({
      where: { requestedById: userId, periodLabel: window.label, automatic: true },
      select: { type: true, scopeKey: true },
    });
    const has = (type: string, key: string) => existing.some((e) => e.type === type && e.scopeKey === key);
    let created = 0;
    for (const c of scope.teacherClasses.slice(0, MAX_MONTHLY_CLASSES)) {
      if (has('CLASS', c.id)) continue;
      await this.save(userId, 'CLASS', c.id, window, await this.classReport(userId, c.id, window, scope), true);
      created += 1;
    }
    if (scope.institution && !has('INSTITUTION', scope.institution.workspaceId)) {
      await this.save(userId, 'INSTITUTION', scope.institution.workspaceId, window, await this.institutionReport(userId, window, scope), true);
      created += 1;
    }
    return created;
  }

  async listSnapshots(userId: string, now: Date = new Date()) {
    await this.ensureMonthly(userId, now);
    const rows = await this.prisma.reportSnapshot.findMany({
      // Os individuais antigos ficam guardados, mas a funcionalidade saiu.
      where: { requestedById: userId, type: { not: 'STUDENT' } },
      select: { id: true, type: true, title: true, periodLabel: true, automatic: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((r) => ({ ...r, periodName: periodName(r.periodLabel), createdAt: r.createdAt.toISOString() }));
  }

  async getSnapshot(userId: string, id: string) {
    const row = await this.prisma.reportSnapshot.findFirst({ where: { id, requestedById: userId, type: { not: 'STUDENT' } } });
    if (!row) throw new NotFoundException('Relatório não encontrado.');
    return { id: row.id, type: row.type, title: row.title, periodLabel: row.periodLabel, periodName: periodName(row.periodLabel), automatic: row.automatic, createdAt: row.createdAt.toISOString(), data: row.data };
  }
}
