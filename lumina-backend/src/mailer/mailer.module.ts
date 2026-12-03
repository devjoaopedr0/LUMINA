import { Global, Module } from '@nestjs/common';
import { EmailCampaignsService } from './email-campaigns.service';
import { EmailContentService } from './email-content.service';
import { EmailLifecycleService } from './email-lifecycle.service';
import { EmailOutboxService } from './email-outbox.service';
import { EmailPreferencesService } from './email-preferences.service';
import { EmailController } from './email.controller';
import { EmailService } from './email.service';
import { MailerService } from './mailer.service';

/** Global: vários módulos pedem e-mails (conta, assinatura, cronograma). Ver docs/EMAILS.md. */
@Global()
@Module({
  controllers: [EmailController],
  providers: [EmailService, MailerService, EmailContentService, EmailOutboxService, EmailLifecycleService, EmailPreferencesService, EmailCampaignsService],
  exports: [EmailService, MailerService, EmailOutboxService, EmailLifecycleService],
})
export class MailerModule {}
