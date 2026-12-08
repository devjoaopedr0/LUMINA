import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserWithProfile } from '../users/users.repository';
import { CreateLevelingPlanDto, CreateLevelingTrackDto, DiagnosisQueryDto, ListLevelingPlansQueryDto } from './leveling.dto';
import { LevelingService } from './leveling.service';

/**
 * Nivelamento. `/recovery-plans` é o caminho antigo (plano de recuperação):
 * continua respondendo enquanto app e API de versões diferentes convivem no
 * deploy. Pode sair depois que o app novo estiver no ar.
 */
@ApiTags('leveling')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller(['leveling', 'recovery-plans'])
export class LevelingController {
  constructor(private readonly service: LevelingService) {}

  @Get('diagnosis')
  @ApiOperation({ summary: 'Diagnóstico de lacunas por matéria e assunto, na ordem da trilha curricular (o aluno, ou professor para aluno da sua turma).' })
  diagnosis(@CurrentUser() user: UserWithProfile, @Query() query: DiagnosisQueryDto) {
    return this.service.diagnosis(user.id, query.studentId ?? user.id);
  }

  @Post('track')
  @ApiOperation({ summary: 'Trilha de nivelamento de uma matéria: um plano para cada lacuna, fundamentos primeiro, até completar as vagas.' })
  track(@CurrentUser() user: UserWithProfile, @Body() dto: CreateLevelingTrackDto) {
    return this.service.createTrack(user.id, dto);
  }

  @Post()
  @ApiOperation({ summary: 'Cria o nivelamento de um assunto (o próprio aluno, ou um professor para aluno da sua turma). Sem assunto, usa o mais fraco.' })
  create(@CurrentUser() user: UserWithProfile, @Body() dto: CreateLevelingPlanDto) {
    return this.service.create(user.id, dto);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Nivelamentos do aluno autenticado, com progresso.' })
  mine(@CurrentUser() user: UserWithProfile) {
    return this.service.listMine(user.id);
  }

  @Get('teacher')
  @ApiOperation({ summary: 'Nivelamentos dos alunos das turmas do professor.' })
  teacher(@CurrentUser() user: UserWithProfile, @Query() query: ListLevelingPlansQueryDto) {
    return this.service.listForTeacher(user.id, query.studentId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Um nivelamento com o progresso de cada etapa.' })
  get(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id, user.id);
  }

  @Post(':id/video')
  @ApiOperation({ summary: 'O aluno marca o estudo dos fundamentos (videoaula) como feito.' })
  video(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.markVideo(id, user.id);
  }

  @Post(':id/cancel')
  @ApiOperation({ summary: 'Cancela o nivelamento (aluno ou quem criou).' })
  cancel(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.cancel(id, user.id);
  }
}
