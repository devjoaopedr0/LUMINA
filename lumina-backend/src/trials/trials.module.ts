import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { AccountType } from '@prisma/client';
import { Transform } from 'class-transformer';
import { Equals, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import type { Request } from 'express';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { clientIp } from '../common/proxy';
import { SharedLimitsService } from '../common/shared-limits.service';
import { PrismaService } from '../database/prisma.service';
import { MailerService } from '../mailer/mailer.service';
import { assertSignupOpen } from '../signup/open-profiles';
import { UserWithProfile } from '../users/users.repository';

/** Duração do teste grátis (combinado em 03/12/2026: substitui os 4 meses de fundador). */
export const TRIAL_MONTHS = 1;
export const TRIAL_ROLES = ['STUDENT', 'TEACHER'] as const;
export type TrialRole = (typeof TRIAL_ROLES)[number];
export const TRIAL_CONSENT =
  'Aceito que a Lumina use meu nome e e-mail para analisar o pedido de teste e enviar o meu acesso. Os Termos de Uso são aceitos no primeiro acesso.';
const PER_IP_PER_HOUR = 10;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value);

export class TrialRequestDto {
  @ApiProperty({ example: 'Marina' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Informe seu nome.' })
  @MaxLength(60)
  firstName!: string;

  @ApiProperty({ example: 'Souza' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Informe seu sobrenome.' })
  @MaxLength(60)
  lastName!: string;

  @ApiProperty({ example: 'marina@demo.lumina.dev' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: TRIAL_ROLES })
  @IsIn(TRIAL_ROLES, { message: 'Escolha aluno ou professor.' })
  role!: TrialRole;

  @ApiPropertyOptional({ description: 'Matéria; obrigatória para professores.' })
  @ValidateIf((dto: TrialRequestDto) => dto.role === 'TEACHER')
  @Transform(trim)
  @IsString({ message: 'Informe a matéria que você leciona.' })
  @MinLength(2, { message: 'Informe a matéria que você leciona.' })
  @MaxLength(60)
  subject?: string;

  @ApiProperty({ description: 'Precisa ser true: a pessoa marcou a autorização.' })
  @Equals(true, { message: 'É preciso autorizar o uso dos dados.' })
  consent!: boolean;

  @ApiPropertyOptional({ example: 'site' })
  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]{1,40}$/)
  source?: string;

  /** Campo escondido: só robôs preenchem. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string;
}

export interface TrialApproval {
  status: 'APPROVED';
  emailSent: boolean;
  /** Só quando o e-mail não saiu: o link para a administração enviar por outro meio. */
  accessUrl?: string;
  accessUntil: string;
  /** null: a pessoa já tinha senha e só precisa entrar. */
  linkExpiresAt: string | null;
}

@Injectable()
export class TrialsService {
  private readonly logger = new Logger(TrialsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: SharedLimitsService,
    private readonly auth: AuthService,
    private readonly mailer: MailerService,
  ) {}

  /** A resposta é sempre a mesma: não revela se o e-mail já tem conta ou pedido. */
  async request(dto: TrialRequestDto, ip: string): Promise<{ ok: true }> {
    if (dto.website) return { ok: true };
    // Pedidos de professor já recebidos seguem na fila: quem decide é a administração.
    assertSignupOpen(dto.role);
    if (!(await this.limits.allow('trial', ip, PER_IP_PER_HOUR, 60 * 60_000))) {
      throw new HttpException('Muitos pedidos. Tente de novo mais tarde.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const existing = await this.prisma.trialRequest.findUnique({ where: { email: dto.email }, select: { status: true } });
    // Pedido já aprovado não volta para a fila.
    if (existing?.status === 'APPROVED') return { ok: true };
    const data = {
      firstName: dto.firstName,
      lastName: dto.lastName,
      role: dto.role,
      subject: dto.role === 'TEACHER' ? dto.subject! : null,
      source: dto.source ?? 'site',
      consent: { text: TRIAL_CONSENT, acceptedAt: new Date().toISOString() },
      status: 'PENDING',
      reviewedAt: null,
      reviewedById: null,
    };
    await this.prisma.trialRequest.upsert({ where: { email: dto.email }, create: { email: dto.email, ...data }, update: data });
    return { ok: true };
  }

  async list(adminId: string) {
    await this.assertAdmin(adminId);
    const rows = await this.prisma.trialRequest.findMany({ orderBy: [{ status: 'desc' }, { createdAt: 'asc' }] });
    return rows.map(({ consent, ...row }) => ({ ...row, consentAcceptedAt: (consent as { acceptedAt?: string })?.acceptedAt ?? null }));
  }

  async approve(adminId: string, id: string): Promise<TrialApproval> {
    await this.assertAdmin(adminId);
    const request = await this.pending(id);
    const existing = await this.prisma.user.findUnique({ where: { email: request.email }, select: { id: true, signupStep: true } });
    // Criou a conta e parou no pagamento: o teste libera essa mesma conta.
    const pendingSignup = existing?.signupStep === 'PLAN' && request.role !== 'TEACHER' ? existing : null;
    if (existing && !pendingSignup) {
      throw new ConflictException('Já existe uma conta com este e-mail. Recuse o pedido ou libere o Premium pela conta.');
    }
    // Marca antes de criar a conta: dois cliques juntos não criam duas contas.
    const claimed = await this.prisma.trialRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'APPROVED', reviewedById: adminId, reviewedAt: new Date() },
    });
    if (!claimed.count) throw new ConflictException('Este pedido já foi analisado.');

    let account: { userId: string; accessUrl: string; accessUntil: Date; linkExpiresAt: Date | null };
    try {
      if (pendingSignup) {
        account = { userId: pendingSignup.id, linkExpiresAt: null, ...(await this.auth.grantTrialToSignup(pendingSignup.id, TRIAL_MONTHS)) };
      } else {
        const created = await this.auth.createTrialAccount({
          email: request.email,
          firstName: request.firstName,
          lastName: request.lastName,
          accountType: request.role === 'TEACHER' ? 'TEACHER' : 'STUDENT_INDEPENDENT',
          teacherSubject: request.subject ?? undefined,
          months: TRIAL_MONTHS,
        });
        account = { userId: created.user.id, accessUrl: created.accessUrl, accessUntil: created.accessUntil, linkExpiresAt: created.linkExpiresAt };
      }
    } catch (error) {
      await this.prisma.trialRequest.update({ where: { id }, data: { status: 'PENDING', reviewedById: null, reviewedAt: null } });
      throw error;
    }
    await this.prisma.trialRequest.update({ where: { id }, data: { userId: account.userId } });

    let emailSent = true;
    try {
      await this.mailer.sendTrialAccessEmail(request.email, { firstName: request.firstName, accessUrl: account.accessUrl, accessUntil: account.accessUntil, existingAccount: !!pendingSignup });
    } catch (error) {
      emailSent = false;
      this.logger.warn(`E-mail do teste não saiu (pedido ${id}): ${(error as Error).message}`);
    }
    return {
      status: 'APPROVED',
      emailSent,
      ...(emailSent ? {} : { accessUrl: account.accessUrl }),
      accessUntil: account.accessUntil.toISOString(),
      linkExpiresAt: account.linkExpiresAt?.toISOString() ?? null,
    };
  }

  async reject(adminId: string, id: string): Promise<{ status: 'REJECTED' }> {
    await this.assertAdmin(adminId);
    await this.pending(id);
    const updated = await this.prisma.trialRequest.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'REJECTED', reviewedById: adminId, reviewedAt: new Date() },
    });
    if (!updated.count) throw new ConflictException('Este pedido já foi analisado.');
    return { status: 'REJECTED' };
  }

  private async pending(id: string) {
    const request = await this.prisma.trialRequest.findUnique({ where: { id } });
    if (!request) throw new NotFoundException('Pedido não encontrado.');
    if (request.status !== 'PENDING') throw new BadRequestException('Este pedido já foi analisado.');
    return request;
  }

  private async assertAdmin(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { accountType: true } });
    if (user?.accountType !== AccountType.ADMIN) throw new ForbiddenException('Só a administração da Lumina analisa os pedidos de teste.');
  }
}

@ApiTags('trials')
@Controller('trials')
export class TrialsController {
  private readonly proxySecret: string | undefined;

  constructor(
    private readonly trials: TrialsService,
    config: ConfigService,
  ) {
    this.proxySecret = config.get<string>('PROXY_SECRET') || undefined;
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Pede o teste grátis de 1 mês (aluno ou professor).' })
  request(@Body() dto: TrialRequestDto, @Req() request: Request) {
    return this.trials.request(dto, clientIp(request, this.proxySecret));
  }

  @Get()
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '(Admin) Pedidos de teste, pendentes primeiro.' })
  list(@CurrentUser() user: UserWithProfile) {
    return this.trials.list(user.id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '(Admin) Aprova: cria a conta com 1 mês de Premium e manda o link de acesso.' })
  approve(@CurrentUser() user: UserWithProfile, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.trials.approve(user.id, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '(Admin) Recusa o pedido.' })
  reject(@CurrentUser() user: UserWithProfile, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.trials.reject(user.id, id);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [TrialsController],
  providers: [TrialsService],
})
export class TrialsModule {}
