import { randomUUID } from 'node:crypto';
import { PUBLISHED_AUTO_GRADED_QUESTION } from '../questions/question-visibility';
import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, LevelingPlan } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { QuestionAccessService } from '../questions/question-access.service';
import { topicLevel, trackIndex } from '../schedules/topic-sequence';
import { CreateLevelingPlanDto, CreateLevelingTrackDto } from './leveling.dto';
import {
  REVIEW_AFTER_DAYS,
  buildSteps,
  computeProgress,
  diagnose,
  outcomeOf,
  trackTopics,
  weakestTopic,
  type MasteryStatus,
  type Difficulty,
  type PoolQuestion,
  type PoolSource,
  type StepDef,
} from './leveling-plan';

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_ACTIVE_PLANS = 3;
const POOL_LIMIT = 60;

const MAX_MATERIALS = 5;

/**
 * Nivelamento (item 42; antes "planos de recuperação"). Diagnostica as
 * lacunas do aluno por matéria e assunto, na ordem da trilha curricular, e
 * monta planos (um assunto, ou uma trilha de assuntos da mesma matéria) que
 * vão dos fundamentos ao avanço, com consolidação e reavaliação do domínio.
 * O aluno cria para si; o professor, para aluno de uma turma em que leciona.
 * Quem vê: o aluno, quem criou e professores das turmas do aluno.
 */
@Injectable()
export class LevelingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: QuestionAccessService,
  ) {}

  async create(actorId: string, dto: CreateLevelingPlanDto, now: Date = new Date()) {
    const studentId = dto.studentId ?? actorId;
    if (studentId !== actorId) await this.assertTeachesStudent(actorId, studentId, dto.classId);

    const active = await this.prisma.levelingPlan.findMany({ where: { studentId, status: 'ACTIVE' }, select: { topicId: true } });
    if (active.length >= MAX_ACTIVE_PLANS) {
      throw new ConflictException(`Já há ${MAX_ACTIVE_PLANS} nivelamentos em andamento. Conclua ou cancele um antes de começar outro.`);
    }

    // 1) Detectar a dificuldade: o assunto escolhido ou o mais fraco do aluno.
    let topic: { id: string; name: string; subjectId: string; subject: { name: string } } | null = null;
    if (dto.topicId) {
      topic = await this.prisma.topic.findUnique({ where: { id: dto.topicId }, select: { id: true, name: true, subjectId: true, subject: { select: { name: true } } } });
      if (!topic) throw new NotFoundException('Assunto não encontrado.');
    } else {
      const mastery = await this.prisma.topicMastery.findMany({
        where: { userId: studentId, ...(dto.subjectId ? { subjectId: dto.subjectId } : {}) },
        select: { topicId: true, masteryScore: true, attempts: true },
      });
      const weakest = weakestTopic(mastery, new Set(active.map((a) => a.topicId)));
      if (!weakest) {
        throw new UnprocessableEntityException('Ainda não há respostas suficientes para identificar a dificuldade. Escolha um assunto.');
      }
      topic = await this.prisma.topic.findUnique({ where: { id: weakest.topicId }, select: { id: true, name: true, subjectId: true, subject: { select: { name: true } } } });
      if (!topic) throw new NotFoundException('Assunto não encontrado.');
    }
    if (active.some((a) => a.topicId === topic!.id)) {
      throw new ConflictException(`Já existe um nivelamento em andamento para ${topic.name}.`);
    }

    const plan = await this.createForTopic(actorId, studentId, topic, { classId: dto.classId, alertId: dto.alertId }, now);
    if (!plan) throw new UnprocessableEntityException(`O banco ainda não tem questões de ${topic.name} nem da matéria para montar o nivelamento.`);
    return this.view(plan, now);
  }

  /** Monta e grava o plano de um assunto; null se o banco não tem questão nenhuma para ele. */
  private async createForTopic(
    actorId: string,
    studentId: string,
    topic: { id: string; name: string; subjectId: string; subject: { name: string } },
    extra: { classId?: string; alertId?: string; trackId?: string; trackPosition?: number },
    now: Date,
  ) {
    // Conteúdo para desenvolver o assunto: funil assunto → habilidade → matéria.
    const { pool, info } = await this.buildPool(studentId, topic.id, topic.subjectId);
    const steps = buildSteps(pool, topic.name);
    if (!steps.some((s) => s.questionIds.length)) return null;
    const baseline = await this.prisma.topicMastery.findUnique({ where: { userId_topicId: { userId: studentId, topicId: topic.id } }, select: { masteryScore: true } });
    return this.prisma.levelingPlan.create({
      data: {
        studentId,
        createdById: actorId,
        classId: extra.classId ?? null,
        alertId: extra.alertId ?? null,
        subjectId: topic.subjectId,
        topicId: topic.id,
        subjectName: topic.subject.name,
        topicName: topic.name,
        steps: steps as unknown as Prisma.InputJsonValue,
        poolInfo: info as unknown as Prisma.InputJsonValue,
        baselineMastery: baseline?.masteryScore ?? null,
        reviewAt: new Date(now.getTime() + REVIEW_AFTER_DAYS * DAY_MS),
        trackId: extra.trackId ?? null,
        trackPosition: extra.trackPosition ?? null,
      },
    });
  }

  /**
   * Diagnóstico: por matéria, os assuntos com lacuna (domínio abaixo de 70 ou
   * marcados para reforço), na ordem da trilha curricular, com as lacunas
   * mais básicas que convém desenvolver antes.
   */
  async diagnosis(viewerId: string, studentId: string) {
    if (studentId !== viewerId) await this.assertTeachesStudent(viewerId, studentId);
    const [mastery, active] = await Promise.all([
      this.prisma.topicMastery.findMany({
        where: { userId: studentId, attempts: { gt: 0 } },
        select: { topicId: true, masteryScore: true, attempts: true, status: true, topic: { select: { name: true } }, subject: { select: { id: true, name: true } } },
      }),
      this.prisma.levelingPlan.findMany({ where: { studentId, status: 'ACTIVE' }, select: { topicId: true } }),
    ]);
    const rows = mastery.map((m) => ({
      topicId: m.topicId,
      topicName: m.topic.name,
      subjectId: m.subject.id,
      subjectName: m.subject.name,
      masteryScore: m.masteryScore,
      attempts: m.attempts,
      status: m.status as MasteryStatus,
      level: topicLevel(m.subject.name, m.topic.name),
      order: trackIndex(m.subject.name, m.topic.name) ?? Number.MAX_SAFE_INTEGER,
    }));
    return {
      activeCount: active.length,
      maxActive: MAX_ACTIVE_PLANS,
      subjects: diagnose(rows, new Set(active.map((a) => a.topicId))),
    };
  }

  /**
   * Trilha de nivelamento de uma matéria: um plano para cada uma das
   * primeiras lacunas da trilha curricular (fundamentos primeiro), até
   * completar as vagas de planos ativos. Assunto sem questão no banco fica de
   * fora e a resposta diz qual.
   */
  async createTrack(actorId: string, dto: CreateLevelingTrackDto, now: Date = new Date()) {
    const studentId = dto.studentId ?? actorId;
    if (studentId !== actorId) await this.assertTeachesStudent(actorId, studentId, dto.classId);
    const { subjects, activeCount } = await this.diagnosis(actorId, studentId);
    const subject = subjects.find((d) => d.subjectId === dto.subjectId);
    if (!subject || !subject.gaps.length) throw new UnprocessableEntityException('Esta matéria não tem lacunas identificadas para nivelar agora.');
    const slots = MAX_ACTIVE_PLANS - activeCount;
    if (slots <= 0) throw new ConflictException(`Já há ${MAX_ACTIVE_PLANS} nivelamentos em andamento. Conclua ou cancele um antes de começar outro.`);
    const picked = trackTopics(subject, slots);
    if (!picked.length) throw new ConflictException('As lacunas desta matéria já estão em nivelamento.');

    const trackId = randomUUID();
    const created: LevelingPlan[] = [];
    const skipped: string[] = [];
    for (const gap of picked) {
      const topic = { id: gap.topicId, name: gap.topicName, subjectId: subject.subjectId, subject: { name: subject.subjectName } };
      const plan = await this.createForTopic(actorId, studentId, topic, { classId: dto.classId, trackId, trackPosition: created.length + 1 }, now);
      if (plan) created.push(plan);
      else skipped.push(gap.topicName);
    }
    if (!created.length) throw new UnprocessableEntityException(`O banco ainda não tem questões para ${skipped.join(', ')}.`);
    return { trackId, plans: await Promise.all(created.map((p) => this.view(p, now))), skipped };
  }

  /** Materiais da central (turmas do aluno) sobre o assunto ou, na falta, a matéria. */
  private async materialsFor(plan: LevelingPlan) {
    const classes = await this.prisma.classMember.findMany({ where: { userId: plan.studentId, class: { archived: false } }, select: { classId: true } });
    if (!classes.length) return [];
    const rows = await this.prisma.material.findMany({
      where: { classId: { in: classes.map((c) => c.classId) }, OR: [{ topicId: plan.topicId }, { subjectId: plan.subjectId, topicId: null }] },
      select: { id: true, title: true, kind: true, topicId: true, url: true, sizeBytes: true },
      orderBy: { createdAt: 'desc' },
      take: MAX_MATERIALS * 2,
    });
    return rows
      .sort((a, b) => Number(b.topicId === plan.topicId) - Number(a.topicId === plan.topicId))
      .slice(0, MAX_MATERIALS)
      .map((m) => ({ id: m.id, title: m.title, kind: m.kind, url: m.url, hasFile: m.sizeBytes !== null, sameTopic: m.topicId === plan.topicId }));
  }

  private async buildPool(studentId: string, topicId: string, subjectId: string) {
    const [personal, bank] = await Promise.all([this.access.getPersonalWorkspace(studentId), this.access.getBankWorkspace()]);
    const workspaceId = { in: [personal?.id, bank?.id].filter((id): id is string => Boolean(id)) };
    const select = { id: true, difficulty: true, enemSkill: true } as const;

    const byTopic = await this.prisma.question.findMany({ where: { workspaceId, topicId, ...PUBLISHED_AUTO_GRADED_QUESTION }, select, take: POOL_LIMIT });
    const skills = [...new Set(byTopic.map((q) => q.enemSkill).filter((s): s is string => Boolean(s)))];
    const bySkill = skills.length
      ? await this.prisma.question.findMany({ where: { workspaceId, subjectId, enemSkill: { in: skills }, NOT: { topicId }, ...PUBLISHED_AUTO_GRADED_QUESTION }, select, take: POOL_LIMIT })
      : [];
    const seen = new Set([...byTopic, ...bySkill].map((q) => q.id));
    const bySubject = (await this.prisma.question.findMany({ where: { workspaceId, subjectId, NOT: { topicId }, ...PUBLISHED_AUTO_GRADED_QUESTION }, select, take: POOL_LIMIT })).filter((q) => !seen.has(q.id));

    const all = [
      ...byTopic.map((q) => ({ ...q, source: 'TOPIC' as PoolSource })),
      ...bySkill.map((q) => ({ ...q, source: 'SKILL' as PoolSource })),
      ...bySubject.map((q) => ({ ...q, source: 'SUBJECT' as PoolSource })),
    ];
    const attempts = await this.prisma.questionAttempt.findMany({
      where: { userId: studentId, questionId: { in: all.map((q) => q.id) } },
      select: { questionId: true, isCorrect: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    const lastCorrect = new Map<string, boolean>();
    for (const a of attempts) lastCorrect.set(a.questionId, a.isCorrect);
    const pool: PoolQuestion[] = all.map((q) => ({
      id: q.id,
      difficulty: q.difficulty as Difficulty,
      source: q.source,
      answeredBefore: lastCorrect.has(q.id),
      alreadyCorrect: lastCorrect.get(q.id) === true,
    }));
    return { pool, info: { topic: byTopic.length, skill: bySkill.length, subject: bySubject.length, skills } };
  }

  /** Professor só age sobre aluno de turma ativa em que leciona. */
  private async assertTeachesStudent(teacherId: string, studentId: string, classId?: string) {
    const shared = await this.prisma.class.findFirst({
      where: {
        archived: false,
        ...(classId ? { id: classId } : {}),
        teachers: { some: { userId: teacherId } },
        members: { some: { userId: studentId } },
      },
      select: { id: true },
    });
    if (!shared) throw new ForbiddenException('Você só pode criar nivelamentos para alunos das suas turmas.');
  }

  private async canView(plan: LevelingPlan, viewerId: string): Promise<boolean> {
    if (plan.studentId === viewerId || plan.createdById === viewerId) return true;
    const shared = await this.prisma.class.count({
      where: { archived: false, teachers: { some: { userId: viewerId } }, members: { some: { userId: plan.studentId } } },
    });
    return shared > 0;
  }

  private async findViewable(id: string, viewerId: string): Promise<LevelingPlan> {
    const plan = await this.prisma.levelingPlan.findUnique({ where: { id } });
    if (!plan || !(await this.canView(plan, viewerId))) throw new NotFoundException('Nivelamento não encontrado.');
    return plan;
  }

  async get(id: string, viewerId: string, now: Date = new Date()) {
    return this.view(await this.findViewable(id, viewerId), now);
  }

  async listMine(studentId: string, now: Date = new Date()) {
    const plans = await this.prisma.levelingPlan.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 20 });
    return Promise.all(plans.map((p) => this.view(p, now)));
  }

  /** Planos dos alunos das turmas do professor (opcionalmente de um aluno). */
  async listForTeacher(teacherId: string, studentId: string | undefined, now: Date = new Date()) {
    const members = await this.prisma.classMember.findMany({
      where: { class: { archived: false, teachers: { some: { userId: teacherId } } }, ...(studentId ? { userId: studentId } : {}) },
      select: { userId: true },
    });
    const ids = [...new Set(members.map((m) => m.userId))];
    if (!ids.length) return [];
    const plans = await this.prisma.levelingPlan.findMany({ where: { studentId: { in: ids } }, orderBy: { createdAt: 'desc' }, take: 100 });
    return Promise.all(plans.map((p) => this.view(p, now)));
  }

  async markVideo(id: string, studentId: string, now: Date = new Date()) {
    const plan = await this.prisma.levelingPlan.findUnique({ where: { id } });
    if (!plan || plan.studentId !== studentId) throw new NotFoundException('Nivelamento não encontrado.');
    const saved = await this.prisma.levelingPlan.update({ where: { id }, data: { videoWatchedAt: plan.videoWatchedAt ?? now } });
    return this.view(saved, now);
  }

  async cancel(id: string, actorId: string, now: Date = new Date()) {
    const plan = await this.findViewable(id, actorId);
    if (plan.studentId !== actorId && plan.createdById !== actorId) throw new ForbiddenException('Só o aluno ou quem criou o nivelamento pode cancelá-lo.');
    if (plan.status !== 'ACTIVE') return this.view(plan, now);
    const saved = await this.prisma.levelingPlan.update({ where: { id }, data: { status: 'CANCELLED', completedAt: now } });
    return this.view(saved, now);
  }

  /** Monta a resposta com o progresso; conclui o plano quando a consolidação termina (reavaliação). */
  private async view(plan: LevelingPlan, now: Date) {
    const steps = plan.steps as unknown as StepDef[];
    const ids = [...new Set(steps.flatMap((s) => s.questionIds))];
    const attempts = ids.length
      ? await this.prisma.questionAttempt.findMany({
          where: { userId: plan.studentId, questionId: { in: ids }, createdAt: { gte: plan.createdAt } },
          select: { questionId: true, isCorrect: true, createdAt: true },
        })
      : [];
    const progress = computeProgress(steps, attempts.map((a) => ({ questionId: a.questionId, isCorrect: a.isCorrect, at: a.createdAt })), plan, now);
    const mastery = await this.prisma.topicMastery.findUnique({
      where: { userId_topicId: { userId: plan.studentId, topicId: plan.topicId } },
      select: { masteryScore: true },
    });
    const student = await this.prisma.user.findUnique({
      where: { id: plan.studentId },
      select: { email: true, profile: { select: { firstName: true, lastName: true } } },
    });
    const studentName = [student?.profile?.firstName, student?.profile?.lastName].filter(Boolean).join(' ') || student?.email || '';
    const materials = await this.materialsFor(plan);
    let current = plan;
    if (plan.status === 'ACTIVE' && progress.finished) {
      current = await this.prisma.levelingPlan.update({
        where: { id: plan.id },
        data: { status: 'COMPLETED', completedAt: now, finalMastery: mastery?.masteryScore ?? null },
      });
    }
    return {
      id: current.id,
      studentId: current.studentId,
      studentName,
      createdById: current.createdById,
      createdBySelf: current.createdById === current.studentId,
      classId: current.classId,
      subjectId: current.subjectId,
      topicId: current.topicId,
      subjectName: current.subjectName,
      topicName: current.topicName,
      status: current.status,
      poolInfo: current.poolInfo,
      baselineMastery: current.baselineMastery,
      currentMastery: current.finalMastery ?? mastery?.masteryScore ?? null,
      reviewAt: current.reviewAt.toISOString(),
      videoWatchedAt: current.videoWatchedAt?.toISOString() ?? null,
      completedAt: current.completedAt?.toISOString() ?? null,
      createdAt: current.createdAt.toISOString(),
      trackId: current.trackId,
      trackPosition: current.trackPosition,
      level: topicLevel(current.subjectName, current.topicName),
      /** Depois da reavaliação: pronto para avançar ou mais um ciclo. */
      outcome: current.status === 'COMPLETED' ? outcomeOf(current.finalMastery) : null,
      materials,
      steps: progress.steps,
    };
  }
}
