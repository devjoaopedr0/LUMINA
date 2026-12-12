import { Controller, Get, Headers, Module, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ClassRoomsModule } from '../class-rooms/class-rooms.module';
import { GroupsModule } from '../groups/groups.module';
import { MailerModule } from '../mailer/mailer.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UploadsModule } from '../uploads/uploads.module';
import { CaptureModule } from '../questions/capture/capture.module';
import { JobsService } from './jobs.service';

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Caminho que o agendamento da Vercel chama direto (sem passar pelo Worker). */
export const JOBS_PATH = '/jobs/run';

@ApiExcludeController()
@Controller()
export class JobsController {
  constructor(
    private readonly jobs: JobsService,
    private readonly config: ConfigService,
  ) {}

  /** Chamado pelo agendamento da Vercel, que envia `Authorization: Bearer <CRON_SECRET>`. */
  @Get('jobs/run')
  run(@Headers('authorization') authorization?: string) {
    const secret = this.config.get<string>('CRON_SECRET');
    // Sem segredo configurado, a rota fica fechada.
    if (!secret || !timingSafeEqual(digest(authorization ?? ''), digest(`Bearer ${secret}`))) throw new UnauthorizedException();
    return this.jobs.runDue();
  }
}

@Module({
  imports: [MailerModule, NotificationsModule, GroupsModule, ClassRoomsModule, UploadsModule, CaptureModule],
  controllers: [JobsController],
  providers: [JobsService],
  exports: [JobsService],
})
export class JobsModule {}
