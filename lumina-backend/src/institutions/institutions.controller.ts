import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllowDuringSignup } from '../common/decorators/allow-during-signup.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { assertSignupOpen } from '../signup/open-profiles';
import type { UserWithProfile } from '../users/users.repository';
import { CreateInstitutionDto } from './institutions.dto';
import { InstitutionsService } from './institutions.service';

@ApiTags('institutions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('institutions')
export class InstitutionsController {
  constructor(private readonly service: InstitutionsService) {}

  @Post()
  @ApiOperation({ summary: 'Cadastra uma instituição e vincula quem criou como Diretor.' })
  createInstitution(@CurrentUser() user: UserWithProfile, @Body() dto: CreateInstitutionDto) {
    // Quem cria vira DIRECTOR: com o cadastro de instituições fechado, aluno não entra por aqui.
    if (user.accountType.startsWith('STUDENT_')) assertSignupOpen('INSTITUTION');
    return this.service.createInstitution(user.id, dto);
  }

  @Get('invites/pending')
  @AllowDuringSignup()
  @ApiOperation({ summary: 'Consulta (sem aceitar) o convite institucional pendente da conta autenticada.' })
  pendingInvite(@CurrentUser() user: UserWithProfile) {
    return this.service.pendingInvite(user.id);
  }

  @Post('invites/accept')
  @AllowDuringSignup()
  @ApiOperation({ summary: 'Aceita o convite institucional pendente da conta autenticada.' })
  acceptInvite(@CurrentUser() user: UserWithProfile) {
    return this.service.acceptInvite(user.id);
  }
}
