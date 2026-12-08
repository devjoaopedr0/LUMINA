import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { sendFile } from '../../common/send-file';
import { UserWithProfile } from '../../users/users.repository';
import {
  CaptureImageDto,
  ContentReportDto,
  FigureUploadDto,
  ListQueryDto,
  ModerateReportDto,
  PublicationRequestDto,
  ReorderImagesDto,
  SaveCaptureDto,
  SolutionDto,
  UpdatePrivateQuestionDto,
} from './capture.dto';
import { CaptureService } from './capture.service';
import { SolutionsService } from './solutions.service';

async function sendImage(res: Response, file: { data: Buffer; mimeType: string }) {
  res.setHeader('Content-Type', file.mimeType);
  // Imagens privadas: só o navegador de quem pediu guarda.
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  await sendFile(res, file.data);
}

/** Captura Inteligente: fotos, reconhecimento e conferência (docs/CAPTURA_INTELIGENTE.md). */
@ApiTags('question-captures')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('question-captures')
export class CaptureController {
  constructor(private readonly captures: CaptureService) {}

  @Post()
  @ApiOperation({ summary: 'Começa uma captura (sem fotos ainda).' })
  create(@CurrentUser() user: UserWithProfile) {
    return this.captures.create(user.id);
  }

  @Get()
  @ApiOperation({ summary: 'Minhas capturas recentes.' })
  list(@CurrentUser() user: UserWithProfile) {
    return this.captures.list(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Andamento e resultado do reconhecimento (o app consulta até terminar).' })
  get(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.captures.get(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Descarta uma captura não salva e as fotos.' })
  async remove(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    await this.captures.remove(user.id, id);
  }

  @Post(':id/images')
  @ApiOperation({ summary: 'Adiciona uma página (JPG, PNG ou WEBP, até 3 MB). As páginas ficam na ordem de envio.' })
  addImage(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CaptureImageDto) {
    return this.captures.addImage(user.id, id, dto);
  }

  @Put(':id/images/order')
  @ApiOperation({ summary: 'Reordena as páginas.' })
  reorder(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReorderImagesDto) {
    return this.captures.reorderImages(user.id, id, dto.imageIds);
  }

  @Delete(':id/images/:imageId')
  @ApiOperation({ summary: 'Remove uma página.' })
  removeImage(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string) {
    return this.captures.removeImage(user.id, id, imageId);
  }

  @Get(':id/images/:imageId')
  @ApiOperation({ summary: 'Uma página da captura (só para o dono).' })
  async image(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Param('imageId', ParseUUIDPipe) imageId: string, @Res() res: Response) {
    await sendImage(res, await this.captures.imageFile(user.id, id, imageId));
  }

  @Post(':id/process')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Começa o reconhecimento em segundo plano. Consulte GET /question-captures/:id.' })
  process(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.captures.process(user.id, id);
  }

  @Post(':id/save')
  @ApiOperation({ summary: 'Salva a questão conferida no acervo privado do aluno.' })
  save(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveCaptureDto) {
    return this.captures.save(user.id, id, dto);
  }
}

/** Acervo privado: questões capturadas, só do dono. */
@ApiTags('my-questions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('my-questions')
export class PrivateQuestionsController {
  constructor(private readonly captures: CaptureService) {}

  @Get()
  @ApiOperation({ summary: 'Questões do meu acervo, com a situação de publicação.' })
  list(@CurrentUser() user: UserWithProfile) {
    return this.captures.listPrivate(user.id);
  }

  @Get(':id')
  get(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.captures.getPrivate(user.id, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita a questão e/ou a origem declarada.' })
  update(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePrivateQuestionDto) {
    return this.captures.updatePrivate(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Apaga a questão, a captura e as fotos.' })
  async remove(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    await this.captures.deletePrivate(user.id, id);
  }

  @Post(':id/figures')
  @ApiOperation({ summary: 'Figura recortada da foto, para usar no enunciado como ![](asset:ID).' })
  addFigure(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FigureUploadDto) {
    return this.captures.addFigure(user.id, id, dto);
  }

  @Delete(':id/figures/:assetId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeFigure(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Param('assetId', ParseUUIDPipe) assetId: string) {
    await this.captures.removeFigure(user.id, id, assetId);
  }

  @Get(':id/duplicates')
  @ApiOperation({ summary: 'Possíveis duplicatas no banco compartilhado.' })
  duplicates(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.captures.duplicates(user.id, id);
  }

  @Post(':id/publication')
  @ApiOperation({ summary: 'Pede a publicação no banco compartilhado (passa por revisão). 422 quando a origem não permite; 409 com duplicatas.' })
  requestPublication(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PublicationRequestDto) {
    return this.captures.requestPublication(user.id, id, dto);
  }

  @Delete(':id/publication')
  @ApiOperation({ summary: 'Cancela o pedido em análise.' })
  withdraw(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.captures.withdraw(user.id, id);
  }
}

/** Resoluções colaborativas e denúncias de questões. */
@ApiTags('question-solutions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('questions/:questionId')
export class SolutionsController {
  constructor(
    private readonly solutions: SolutionsService,
    private readonly captures: CaptureService,
  ) {}

  @Post('reports')
  @ApiOperation({ summary: 'Denuncia um problema ou sugere uma correção na questão.' })
  reportQuestion(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Body() dto: ContentReportDto) {
    return this.captures.reportQuestion(user.id, questionId, dto);
  }

  @Get('solutions')
  @ApiOperation({ summary: 'Resoluções de estudantes (mais úteis primeiro).' })
  list(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string) {
    return this.solutions.list(user.id, questionId);
  }

  @Post('solutions')
  @ApiOperation({ summary: 'Publica uma resolução (aparece na hora, como contribuição de estudante).' })
  create(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Body() dto: SolutionDto) {
    return this.solutions.create(user.id, questionId, dto);
  }

  @Patch('solutions/:solutionId')
  update(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Param('solutionId', ParseUUIDPipe) solutionId: string, @Body() dto: SolutionDto) {
    return this.solutions.update(user.id, questionId, solutionId, dto);
  }

  @Delete('solutions/:solutionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Param('solutionId', ParseUUIDPipe) solutionId: string) {
    await this.solutions.remove(user.id, questionId, solutionId);
  }

  @Get('solutions/:solutionId/revisions')
  @ApiOperation({ summary: 'Histórico de edição.' })
  revisions(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Param('solutionId', ParseUUIDPipe) solutionId: string) {
    return this.solutions.revisions(user.id, questionId, solutionId);
  }

  @Post('solutions/:solutionId/vote')
  @ApiOperation({ summary: '"Me ajudou".' })
  vote(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Param('solutionId', ParseUUIDPipe) solutionId: string) {
    return this.solutions.vote(user.id, questionId, solutionId, true);
  }

  @Delete('solutions/:solutionId/vote')
  unvote(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Param('solutionId', ParseUUIDPipe) solutionId: string) {
    return this.solutions.vote(user.id, questionId, solutionId, false);
  }

  @Post('solutions/:solutionId/reports')
  @ApiOperation({ summary: 'Denuncia uma resolução. Com denúncias de 3 pessoas, ela fica oculta até a revisão.' })
  report(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Param('solutionId', ParseUUIDPipe) solutionId: string, @Body() dto: ContentReportDto) {
    return this.solutions.report(user.id, questionId, solutionId, dto);
  }

  @Post('solutions/:solutionId/images')
  addImage(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Param('solutionId', ParseUUIDPipe) solutionId: string, @Body() dto: FigureUploadDto) {
    return this.solutions.addImage(user.id, questionId, solutionId, dto);
  }

  @Delete('solutions/:solutionId/images/:imageId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeImage(
    @CurrentUser() user: UserWithProfile,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Param('solutionId', ParseUUIDPipe) solutionId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
  ) {
    await this.solutions.removeImage(user.id, questionId, solutionId, imageId);
  }

  @Get('solutions/:solutionId/images/:imageId')
  async image(
    @CurrentUser() user: UserWithProfile,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Param('solutionId', ParseUUIDPipe) solutionId: string,
    @Param('imageId', ParseUUIDPipe) imageId: string,
    @Res() res: Response,
  ) {
    await sendImage(res, await this.solutions.imageFile(user.id, questionId, solutionId, imageId));
  }

  @Post('solutions/:solutionId/ai-review')
  @ApiOperation({ summary: 'A LuminIA aponta possíveis inconsistências na sua resolução (sem certificar).' })
  aiReview(@CurrentUser() user: UserWithProfile, @Param('questionId', ParseUUIDPipe) questionId: string, @Param('solutionId', ParseUUIDPipe) solutionId: string) {
    return this.solutions.aiReview(user.id, questionId, solutionId);
  }
}

/** Moderação de contribuições e denúncias (gestores do banco central). */
@ApiTags('exam-bank')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('exam-bank')
export class ModerationController {
  constructor(private readonly solutions: SolutionsService) {}

  @Get('contributions')
  @ApiOperation({ summary: 'Contribuições de estudantes (padrão: em análise). Aprovar ou devolver: PATCH /exam-bank/questions/:id/status.' })
  contributions(@CurrentUser() user: UserWithProfile, @Query() query: ListQueryDto) {
    return this.solutions.listContributions(user.id, query.status);
  }

  @Get('reports')
  @ApiOperation({ summary: 'Denúncias (padrão: abertas).' })
  reports(@CurrentUser() user: UserWithProfile, @Query() query: ListQueryDto) {
    return this.solutions.listReports(user.id, query.status);
  }

  @Patch('reports/:id')
  @ApiOperation({ summary: 'Resolve ou descarta uma denúncia; pode ocultar, remover ou restaurar a resolução.' })
  moderate(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ModerateReportDto) {
    return this.solutions.moderateReport(user.id, id, dto);
  }
}
