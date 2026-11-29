import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { AccountType, UserStatus } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { CampaignDto } from './email.dto';
import { EmailService } from './email.service';

const PAGE = 500;

/**
 * Comunicados da administração: novidades e ofertas. Só vão para quem
 * autorizou aquele tipo. Simula por padrão; para enviar de verdade é preciso
 * mandar `dryRun: false`.
 */
@Injectable()
export class EmailCampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailService,
  ) {}

  async publish(adminId: string, dto: CampaignDto) {
    const admin = await this.prisma.user.findUnique({ where: { id: adminId }, select: { accountType: true } });
    if (admin?.accountType !== AccountType.ADMIN) throw new ForbiddenException('Só a administração da Lumina envia comunicados.');

    const kind = dto.kind;
    const preference = kind === 'product_news' ? 'productNews' : 'promotions';
    const where = {
      status: UserStatus.ACTIVE,
      deletedAt: null,
      emailVerified: true,
      emailPreference: preference === 'productNews'
        ? { productNews: true, newsConsentAt: { not: null } }
        : { promotions: true, promotionConsentAt: { not: null } },
    };
    const recipients = await this.prisma.user.count({ where });
    if (dto.dryRun !== false) return { dryRun: true, recipients, queued: 0 };

    if (!this.emails.queueEnabled || !this.emails.featureEnabled(preference)) {
      throw new ServiceUnavailableException('O envio de comunicados está desligado (EMAIL_ENABLED e EMAIL_MARKETING_ENABLED).');
    }
    if (!recipients) throw new BadRequestException('Ninguém autorizou receber este tipo de e-mail.');

    const content = { kind, subject: dto.subject, title: dto.title, body: dto.body, ctaLabel: dto.ctaLabel ?? null, ctaPath: dto.ctaPath ?? null };
    const contentHash = createHash('sha256').update(JSON.stringify(content)).digest('hex');
    // Repetir o mesmo comunicado retoma um envio interrompido; não duplica.
    const campaign = await this.prisma.emailCampaign.upsert({
      where: { contentHash },
      update: {},
      create: { ...content, contentHash, createdById: adminId },
      select: { id: true },
    });

    let queued = 0;
    for (let cursor: string | undefined; ; ) {
      const users = await this.prisma.user.findMany({
        where, select: { id: true }, orderBy: { id: 'asc' }, take: PAGE, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      queued += await this.emails.enqueueMany(users.map(({ id }) => ({
        kind, userId: id, dedupeKey: `campaign:${campaign.id}:${id}`, refs: { campaignId: campaign.id },
      })));
      if (users.length < PAGE) break;
      cursor = users[users.length - 1].id;
    }
    return { dryRun: false, recipients, queued };
  }
}
