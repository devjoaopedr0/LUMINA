import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, PartialType } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserWithProfile } from '../../users/users.repository';
import {
  ApplicationDto,
  AssetUploadDto,
  BankImportDto,
  BankQuestionDto,
  BoardDto,
  EditionDto,
  MergeDto,
  OfficialAnswerKeyDto,
  PaperDto,
  PhaseDto,
  SeriesDto,
  StatusChangeDto,
} from './exam-bank.dto';
import { ExamBankService } from './exam-bank.service';

class UpdateBoardDto extends PartialType(BoardDto) {}
class UpdateSeriesDto extends PartialType(SeriesDto) {}
class UpdateBankQuestionDto extends PartialType(BankQuestionDto) {}

/**
 * Banco Multibancas (docs/BANCO_MULTIBANCAS.md). O catálogo é aberto a quem
 * está logado (alimenta os filtros); o resto exige gerenciar o banco central.
 * A listagem e o detalhe das questões continuam em GET /questions.
 */
@ApiTags('exam-bank')
@Controller('exam-bank')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ExamBankController {
  constructor(private readonly service: ExamBankService) {}

  @Get('catalog')
  @ApiOperation({ summary: 'Bancas → exames → edições, com a contagem de questões publicadas.' })
  catalog() {
    return this.service.catalog();
  }

  @Get('summary')
  @ApiOperation({ summary: 'Painel do banco: questões por situação, formato, gabarito e origem.' })
  summary(@CurrentUser() user: UserWithProfile) {
    return this.service.summary(user.id);
  }

  @Post('boards')
  createBoard(@CurrentUser() user: UserWithProfile, @Body() dto: BoardDto) {
    return this.service.createBoard(user.id, dto);
  }

  @Patch('boards/:id')
  updateBoard(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBoardDto) {
    return this.service.updateBoard(user.id, id, dto);
  }

  @Post('series')
  createSeries(@CurrentUser() user: UserWithProfile, @Body() dto: SeriesDto) {
    return this.service.createSeries(user.id, dto);
  }

  @Patch('series/:id')
  updateSeries(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSeriesDto) {
    return this.service.updateSeries(user.id, id, dto);
  }

  @Post('editions')
  createEdition(@CurrentUser() user: UserWithProfile, @Body() dto: EditionDto) {
    return this.service.createEdition(user.id, dto);
  }

  @Get('editions/:id')
  @ApiOperation({ summary: 'Edição com aplicações, fases, cadernos e contagens.' })
  edition(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.edition(user.id, id);
  }

  @Post('applications')
  createApplication(@CurrentUser() user: UserWithProfile, @Body() dto: ApplicationDto) {
    return this.service.createApplication(user.id, dto);
  }

  @Post('phases')
  createPhase(@CurrentUser() user: UserWithProfile, @Body() dto: PhaseDto) {
    return this.service.createPhase(user.id, dto);
  }

  @Post('papers')
  createPaper(@CurrentUser() user: UserWithProfile, @Body() dto: PaperDto) {
    return this.service.createPaper(user.id, dto);
  }

  @Post('papers/:id/answer-key')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Gabarito oficial do caderno: confere as questões ligadas e marca oficial ou contestado.' })
  applyAnswerKey(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OfficialAnswerKeyDto) {
    return this.service.applyAnswerKey(user.id, id, dto);
  }

  @Post('questions')
  @ApiOperation({ summary: 'Cadastro manual em qualquer formato. Nasce como rascunho.' })
  createQuestion(@CurrentUser() user: UserWithProfile, @Body() dto: BankQuestionDto) {
    return this.service.createQuestion(user.id, dto);
  }

  @Post('questions/import')
  @ApiOperation({ summary: 'Lote estruturado (JSON). Cada questão entra como rascunho; os erros voltam por posição.' })
  importBatch(@CurrentUser() user: UserWithProfile, @Body() dto: BankImportDto) {
    return this.service.importBatch(user.id, dto);
  }

  @Patch('questions/:id')
  updateQuestion(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBankQuestionDto) {
    return this.service.updateQuestion(user.id, id, dto);
  }

  @Post('questions/:id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revisão: enviar, aprovar (publica), rejeitar (com motivo), arquivar, voltar a rascunho.' })
  changeStatus(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusChangeDto) {
    return this.service.changeStatus(user.id, id, dto);
  }

  @Get('questions/:id/revisions')
  revisions(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.revisions(user.id, id);
  }

  @Post('questions/:id/assets')
  @ApiOperation({ summary: 'Imagem da questão (PNG, JPEG, WebP ou GIF, até 2 MB). Devolve o Markdown para o enunciado.' })
  addAsset(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssetUploadDto) {
    return this.service.addAsset(user.id, id, dto);
  }

  @Delete('questions/:id/assets/:assetId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeAsset(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Param('assetId', ParseUUIDPipe) assetId: string) {
    await this.service.removeAsset(user.id, id, assetId);
  }

  @Get('duplicates')
  @ApiOperation({ summary: 'Possíveis duplicatas: mesmo conteúdo, ou mesma edição e número.' })
  duplicates(@CurrentUser() user: UserWithProfile) {
    return this.service.duplicates(user.id);
  }

  @Post('questions/:id/merge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Arquiva a questão como duplicata da que fica. As respostas antigas continuam no histórico.' })
  merge(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MergeDto) {
    return this.service.merge(user.id, id, dto);
  }
}
