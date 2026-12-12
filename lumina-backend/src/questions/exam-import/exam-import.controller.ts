import { Body, Controller, DefaultValuePipe, Get, Header, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserWithProfile } from '../../users/users.repository';
import { AnswerKeyReadDto, ExamFigureUploadDto, PageUploadDto, StartImportDto } from './exam-import.dto';
import { ExamImportService } from './exam-import.service';
import { GenerateBankQuestionsDto } from './question-generation.dto';
import { QuestionGenerationService } from './question-generation.service';

/** Importação de provas em PDF (docs/IMPORTACAO_PROVAS.md). Exige gerenciar o banco central. */
@ApiTags('exam-bank')
@Controller('exam-bank/papers/:paperId')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ExamImportController {
  constructor(private readonly service: ExamImportService) {}

  @Get('import')
  @ApiOperation({ summary: 'Situação da importação: páginas lidas e questões encontradas.' })
  status(@CurrentUser() user: UserWithProfile, @Param('paperId', ParseUUIDPipe) paperId: string) {
    return this.service.status(user.id, paperId);
  }

  @Post('import')
  @ApiOperation({ summary: 'Começa a importação de um PDF (quantas páginas, link oficial).' })
  start(@CurrentUser() user: UserWithProfile, @Param('paperId', ParseUUIDPipe) paperId: string, @Body() dto: StartImportDto) {
    return this.service.start(user.id, paperId, dto);
  }

  @Put('pages/:pageNumber')
  @ApiOperation({ summary: 'Imagem e texto de uma página do PDF.' })
  putPage(
    @CurrentUser() user: UserWithProfile,
    @Param('paperId', ParseUUIDPipe) paperId: string,
    @Param('pageNumber', ParseIntPipe) pageNumber: number,
    @Body() dto: PageUploadDto,
  ) {
    return this.service.putPage(user.id, paperId, pageNumber, dto);
  }

  @Get('pages/:pageNumber/image')
  @Header('Content-Type', 'image/jpeg')
  @Header('Cache-Control', 'private, max-age=300')
  async pageImage(@CurrentUser() user: UserWithProfile, @Param('paperId', ParseUUIDPipe) paperId: string, @Param('pageNumber', ParseIntPipe) pageNumber: number) {
    return new StreamableFile(await this.service.pageImage(user.id, paperId, pageNumber));
  }

  @Post('pages/:pageNumber/read')
  @ApiOperation({ summary: 'A LuminIA lê a página e grava as questões como rascunho do caderno.' })
  readPage(@CurrentUser() user: UserWithProfile, @Param('paperId', ParseUUIDPipe) paperId: string, @Param('pageNumber', ParseIntPipe) pageNumber: number) {
    return this.service.readPage(user.id, paperId, pageNumber);
  }

  @Post('questions/:number/figures')
  @ApiOperation({ summary: 'Figura recortada da página: entra no lugar do marcador [Figura N].' })
  addFigure(
    @CurrentUser() user: UserWithProfile,
    @Param('paperId', ParseUUIDPipe) paperId: string,
    @Param('number', ParseIntPipe) number: number,
    @Body() dto: ExamFigureUploadDto,
  ) {
    return this.service.addFigure(user.id, paperId, number, dto);
  }

  @Post('answer-key/read')
  @ApiOperation({ summary: 'Lê o gabarito oficial em imagem (não grava).' })
  readAnswerKey(@CurrentUser() user: UserWithProfile, @Param('paperId', ParseUUIDPipe) paperId: string, @Body() dto: AnswerKeyReadDto) {
    return this.service.readAnswerKey(user.id, paperId, dto);
  }
}

/**
 * Questões geradas pela LuminIA "no estilo de" um exame (docs/IMPORTACAO_PROVAS.md).
 * Exige gerenciar o banco central.
 */
@ApiTags('exam-bank')
@Controller('exam-bank')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class QuestionGenerationController {
  constructor(private readonly service: QuestionGenerationService) {}

  @Get('series/:seriesId/trends')
  @ApiOperation({ summary: 'Assuntos mais cobrados nas provas oficiais do exame.' })
  trends(
    @CurrentUser() user: UserWithProfile,
    @Param('seriesId', ParseUUIDPipe) seriesId: string,
    @Query('years', new DefaultValuePipe(5), ParseIntPipe) years: number,
  ) {
    return this.service.trends(user.id, seriesId, years);
  }

  @Post('generate')
  @ApiOperation({ summary: 'A LuminIA cria questões no estilo do exame; publica as que passam na conferência.' })
  generate(@CurrentUser() user: UserWithProfile, @Body() dto: GenerateBankQuestionsDto) {
    return this.service.generate(user.id, dto);
  }
}
