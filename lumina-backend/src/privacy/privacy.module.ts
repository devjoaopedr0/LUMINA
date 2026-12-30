import { Body, Controller, Get, HttpCode, Module, Post, Res, UseGuards } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllowDuringSignup } from '../common/decorators/allow-during-signup.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserWithProfile } from '../users/users.repository';
import { AccessLogInterceptor } from './access-log.interceptor';
import { AccessLogService } from './access-log.service';
import { DELETE_CONFIRMATION } from './account-data';
import { AccountDeletionService } from './account-deletion.service';
import { AccountExportService } from './account-export.service';

export class DeleteAccountDto {
  @ApiProperty({ example: DELETE_CONFIRMATION, description: `A palavra ${DELETE_CONFIRMATION}, digitada pela pessoa.` })
  @IsString()
  @MaxLength(40)
  confirmation!: string;

  @ApiPropertyOptional({ description: 'Senha atual (contas com senha).' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string;
}

/** Direitos do titular (LGPD, art. 18): cópia dos dados e exclusão da conta. */
@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@AllowDuringSignup()
@Controller('users/me')
export class PrivacyController {
  constructor(
    private readonly exports: AccountExportService,
    private readonly deletion: AccountDeletionService,
  ) {}

  @Get('export')
  @ApiOperation({ summary: 'Baixa uma cópia dos seus dados (JSON, sem fotos e PDFs).' })
  async export(@CurrentUser() user: UserWithProfile, @Res() res: Response) {
    const data = await this.exports.export(user.id);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lumina-meus-dados-${new Date().toISOString().slice(0, 10)}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(JSON.stringify(data, null, 2));
  }

  @Post('delete')
  @HttpCode(204)
  @ApiOperation({ summary: 'Exclui a conta de aluno. As respostas nas turmas ficam anônimas. Não pode ser desfeito.' })
  delete(@CurrentUser() user: UserWithProfile, @Body() dto: DeleteAccountDto) {
    return this.deletion.delete(user.id, dto);
  }
}

@Module({
  controllers: [PrivacyController],
  providers: [AccessLogService, AccountExportService, AccountDeletionService, { provide: APP_INTERCEPTOR, useClass: AccessLogInterceptor }],
})
export class PrivacyModule {}
