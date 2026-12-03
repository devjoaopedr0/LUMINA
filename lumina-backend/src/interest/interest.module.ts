import { Body, Controller, Get, HttpCode, Injectable, Module, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { AccountType } from '@prisma/client';
import { Transform } from 'class-transformer';
import { Equals, IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { clientIp } from '../common/proxy';
import { SharedLimitsService } from '../common/shared-limits.service';
import { PrismaService } from '../database/prisma.service';
import { UserWithProfile } from '../users/users.repository';

export const INTEREST_ROLES = ['STUDENT', 'TEACHER'] as const;
export type InterestRole = (typeof INTEREST_ROLES)[number];
/** Texto aceito pela pessoa; vai junto no JSON para mostrar o que foi autorizado. */
export const INTEREST_CONSENT =
  'Aceito que a Lumina guarde meu nome e e-mail para me avisar sobre o lançamento e o acesso à plataforma.';
const PER_IP_PER_HOUR = 10;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class InterestSignupDto {
  @ApiProperty({ example: 'Marina Souza' })
  @Transform(trim)
  @IsString()
  @MinLength(2, { message: 'Informe seu nome.' })
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'marina@demo.lumina.dev' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @MaxLength(254)
  email!: string;

  @ApiProperty({ enum: INTEREST_ROLES })
  @IsIn(INTEREST_ROLES, { message: 'Escolha aluno ou professor.' })
  role!: InterestRole;

  @ApiProperty({ description: 'Precisa ser true: a pessoa marcou a autorização.' })
  @Equals(true, { message: 'É preciso autorizar o uso dos dados.' })
  consent!: boolean;

  @ApiPropertyOptional({ example: 'qrcode' })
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

@Injectable()
export class InterestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: SharedLimitsService,
  ) {}

  async register(dto: InterestSignupDto, ip: string): Promise<{ ok: true }> {
    // Robô: responde igual, sem gravar.
    if (dto.website) return { ok: true };
    if (!(await this.limits.allow('interest', ip, PER_IP_PER_HOUR, 60 * 60_000))) {
      throw new HttpException('Muitos envios. Tente de novo mais tarde.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const source = dto.source ?? 'site';
    const data = {
      name: dto.name,
      email: dto.email,
      role: dto.role,
      source,
      consent: { text: INTEREST_CONSENT, acceptedAt: new Date().toISOString() },
    };
    await this.prisma.interestSignup.upsert({
      where: { email: dto.email },
      create: { email: dto.email, role: dto.role, source, data },
      update: { role: dto.role, source, data },
    });
    return { ok: true };
  }

  async export(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { accountType: true } });
    if (user?.accountType !== AccountType.ADMIN) throw new ForbiddenException('Só a administração da Lumina vê os interessados.');
    const rows = await this.prisma.interestSignup.findMany({ orderBy: { createdAt: 'asc' } });
    return rows.map((row) => ({ id: row.id, ...(row.data as object), createdAt: row.createdAt, updatedAt: row.updatedAt }));
  }
}

@ApiTags('interest')
@Controller('interest')
export class InterestController {
  private readonly proxySecret: string | undefined;

  constructor(
    private readonly interest: InterestService,
    config: ConfigService,
  ) {
    this.proxySecret = config.get<string>('PROXY_SECRET') || undefined;
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Formulário do QR code: guarda nome, e-mail e se é aluno ou professor.' })
  register(@Body() dto: InterestSignupDto, @Req() request: Request) {
    return this.interest.register(dto, clientIp(request, this.proxySecret));
  }

  @Get('export')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '(Admin) Baixa todos os interessados em JSON.' })
  async export(@CurrentUser() user: UserWithProfile, @Res({ passthrough: true }) response: Response) {
    const rows = await this.interest.export(user.id);
    response.setHeader('Content-Disposition', 'attachment; filename="lumina-interessados.json"');
    response.setHeader('Cache-Control', 'no-store');
    return rows;
  }
}

@Module({
  controllers: [InterestController],
  providers: [InterestService],
})
export class InterestModule {}
