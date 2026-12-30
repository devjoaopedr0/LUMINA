import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PlanUsageService } from '../plans/plan-usage.service';
import { QuestionResponseDto } from '../questions/dto/question-response.dto';
import { UserWithProfile } from '../users/users.repository';
import { AdaptQuestionDto, SaveAdaptedQuestionDto } from './adapt-question.dto';
import { AdaptationPreview, AdaptQuestionService } from './adapt-question.service';

/** A gestão só acompanha (docs/PLANOS_E_ASSINATURAS.md); criar conteúdo é do professor. */
const ALLOWED = ['TEACHER', 'ADMIN'];

@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('ai/questions/adapt')
export class AdaptQuestionController {
  constructor(
    private readonly service: AdaptQuestionService,
    private readonly planUsage: PlanUsageService,
  ) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Propõe uma adaptação da questão para os alunos do professor', description: 'Não grava nada: devolve a original e a proposta, para o professor conferir e editar.' })
  @ApiResponse({ status: 403, description: 'Só professores.' })
  @ApiResponse({ status: 502, description: 'A IA devolveu uma adaptação inválida.' })
  preview(@CurrentUser() user: UserWithProfile, @Body() dto: AdaptQuestionDto): Promise<AdaptationPreview> {
    this.assertTeacher(user);
    return this.planUsage.withQuota(user.id, 'LUMINIA_MESSAGE', () => this.service.preview(user.id, dto));
  }

  @Get(':questionId')
  @ApiOperation({ summary: 'Questão com o gabarito, para o professor editar sozinho', description: 'Não usa IA nem gasta a cota.' })
  manual(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string): Promise<AdaptationPreview> {
    this.assertTeacher(user);
    return this.service.manual(user.id, questionId);
  }

  @Post('save')
  @ApiOperation({ summary: 'Salva a adaptação conferida no espaço do professor' })
  @ApiResponse({ status: 201, type: QuestionResponseDto })
  save(@CurrentUser() user: UserWithProfile, @Body() dto: SaveAdaptedQuestionDto): Promise<QuestionResponseDto> {
    this.assertTeacher(user);
    return this.service.save(user.id, dto);
  }

  private assertTeacher(user: UserWithProfile): void {
    if (!ALLOWED.includes(user.accountType)) throw new ForbiddenException('Adaptar questões é um recurso dos professores.');
  }
}
