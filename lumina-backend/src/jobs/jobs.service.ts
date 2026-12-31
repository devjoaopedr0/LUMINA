import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { ClassRoomsService } from '../class-rooms/class-rooms.service';
import { isServerless, runInBackground } from '../common/serverless';
import { SharedLimitsService } from '../common/shared-limits.service';
import { GroupRoomsService } from '../groups/group-rooms.service';
import { EMAIL_RULES } from '../mailer/email-catalog';
import { EmailLifecycleService } from '../mailer/email-lifecycle.service';
import { EmailOutboxService } from '../mailer/email-outbox.service';
import { EmailService } from '../mailer/email.service';
import { NOTIFICATION_RULES } from '../notifications/notification-rules';
import { NotificationSchedulerService } from '../notifications/notification-scheduler.service';
import { MercadoPagoService } from '../plans/mercado-pago.service';
import { UploadsService } from '../uploads/uploads.service';
import { CaptureService } from '../questions/capture/capture.service';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

interface Job {
  name: string;
  everyMs: number;
  run: () => Promise<unknown>;
}

/**
 * Tarefas automáticas na Vercel. Lá não existe processo sempre ligado, e o
 * plano grátis só agenda uma execução por dia. Por isso elas pegam carona nas
 * requisições (depois da resposta) e rodam todas no agendamento diário.
 *
 * Um contador no banco garante no máximo uma execução por intervalo entre
 * todas as instâncias. No servidor normal, os timers de cada serviço
 * continuam valendo, e nada aqui roda.
 */
@Injectable()
export class JobsService implements OnModuleInit {
  private readonly logger = new Logger(JobsService.name);
  private nextCheck = 0;
  private draining = false;

  private readonly outboxJob: Job;
  private readonly jobs: Job[];

  constructor(
    private readonly limits: SharedLimitsService,
    private readonly emails: EmailService,
    outbox: EmailOutboxService,
    lifecycle: EmailLifecycleService,
    notifications: NotificationSchedulerService,
    groupRooms: GroupRoomsService,
    classRooms: ClassRoomsService,
    uploads: UploadsService,
    captures: CaptureService,
    mercadoPago: MercadoPagoService,
  ) {
    this.outboxJob = { name: 'emails', everyMs: EMAIL_RULES.pollSeconds * SECOND, run: () => outbox.run() };
    this.jobs = [
      { name: 'group-rooms', everyMs: MINUTE, run: () => groupRooms.sweep(new Date()) },
      { name: 'class-rooms', everyMs: MINUTE, run: () => classRooms.sweep(new Date()) },
      { name: 'notifications', everyMs: NOTIFICATION_RULES.sweepEveryMinutes * MINUTE, run: () => notifications.run(new Date()) },
      // Antes dos e-mails: quem acabou de renovar não recebe "seu Premium terminou".
      { name: 'subscription-renewals', everyMs: 6 * 60 * MINUTE, run: () => mercadoPago.syncDue() },
      // Só põe na fila; as chaves únicas impedem repetição no mesmo dia.
      { name: 'email-lifecycle', everyMs: 60 * MINUTE, run: () => lifecycle.run() },
      { name: 'uploads', everyMs: 30 * MINUTE, run: () => uploads.cleanup() },
      // Capturas não salvas há 30 dias somem com as fotos.
      { name: 'captures', everyMs: 6 * 60 * MINUTE, run: () => captures.cleanup() },
      { name: 'counters', everyMs: 6 * 60 * MINUTE, run: () => this.limits.cleanup() },
      // Por último: já envia o que as outras puseram na fila.
      this.outboxJob,
    ];
  }

  onModuleInit() {
    if (!isServerless()) return;
    this.emails.onQueued = () => {
      if (this.draining) return;
      this.draining = true;
      runInBackground(this.drainSoon().finally(() => { this.draining = false; }));
    };
  }

  /** Chamado a cada requisição; consulta o banco no máximo a cada 30 s por instância. */
  onRequest(now = Date.now()): void {
    if (!isServerless() || now < this.nextCheck) return;
    this.nextCheck = now + 30 * SECOND;
    runInBackground(this.runDue());
  }

  /** Roda o que estiver na hora. Devolve o nome do que rodou e do que falhou. */
  async runDue(): Promise<{ ran: string[]; failed: string[] }> {
    const ran: string[] = [];
    const failed: string[] = [];
    for (const job of this.jobs) {
      const result = await this.runIfDue(job);
      if (result !== 'skipped') (result === 'ok' ? ran : failed).push(job.name);
    }
    return { ran, failed };
  }

  private async runIfDue(job: Job): Promise<'ok' | 'failed' | 'skipped'> {
    // Sem o banco não dá para garantir que outra instância não está rodando.
    if (!(await this.limits.take(`job:${job.name}`, 1, job.everyMs))?.allowed) return 'skipped';
    try {
      await job.run();
      return 'ok';
    } catch (error) {
      this.logger.warn(`Tarefa ${job.name} falhou: ${(error as { code?: string }).code ?? (error as Error).name}`);
      return 'failed';
    }
  }

  /** E-mail novo na fila: envia logo, sem esperar outra pessoa usar o app. */
  private async drainSoon(): Promise<void> {
    if ((await this.runIfDue(this.outboxJob)) !== 'skipped') return;
    // Outra rodada foi há poucos segundos e pode não ter visto este e-mail.
    await sleep(this.outboxJob.everyMs + SECOND);
    await this.runIfDue(this.outboxJob);
  }
}
