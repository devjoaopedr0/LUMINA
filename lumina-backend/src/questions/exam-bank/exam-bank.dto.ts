import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionAnswerStatus, QuestionDifficulty, QuestionSourceType, QuestionStatus, QuestionType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AlternativeDto } from '../dto/create-question.dto';

export class BoardDto {
  @ApiProperty({ example: 'vunesp' })
  @Matches(/^[a-z0-9-]{2,40}$/, { message: 'slug: só letras minúsculas, números e hífen (2 a 40).' })
  slug: string;

  @ApiProperty({ example: 'Fundação Vunesp' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @ApiProperty({ example: 'VUNESP' })
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  shortName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class SeriesDto {
  @ApiProperty()
  @IsUUID('4')
  boardId: string;

  @ApiProperty({ example: 'unesp' })
  @Matches(/^[a-z0-9-]{2,40}$/, { message: 'slug: só letras minúsculas, números e hífen (2 a 40).' })
  slug: string;

  @ApiProperty({ example: 'Vestibular UNESP' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name: string;

  @ApiProperty({ example: 'UNESP', description: 'Nome curto usado nas questões e edições.' })
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  examName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class EditionDto {
  @ApiProperty()
  @IsUUID('4')
  seriesId: string;

  @ApiProperty({ example: 2024 })
  @IsInt()
  @Min(1970)
  @Max(2100)
  year: number;

  @ApiPropertyOptional({ example: 'UNESP 2024', description: 'Padrão: exame + ano.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class ApplicationDto {
  @ApiProperty()
  @IsUUID('4')
  examId: string;

  @ApiProperty({ example: 'Regular', description: 'Regular, reaplicação, PPL…' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

export class PhaseDto {
  @ApiProperty()
  @IsUUID('4')
  applicationId: string;

  @ApiProperty({ example: '1ª fase' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @ApiPropertyOptional({ example: '2024-11-17' })
  @IsOptional()
  @IsDateString()
  date?: string;
}

export class PaperDto {
  @ApiProperty({ description: 'Edição (exame + ano).' })
  @IsUUID('4')
  examId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  phaseId?: string;

  @ApiPropertyOptional({ example: 'Conhecimentos Gerais' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  bookletName?: string;

  @ApiPropertyOptional({ example: 'Azul' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  bookletColor?: string;

  @ApiPropertyOptional({ example: 'Inglês' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  language?: string;

  @ApiPropertyOptional({ description: 'PDF oficial.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  pdfUrl?: string;
}

export class OfficialAnswerKeyDto {
  @ApiProperty({
    description: 'Número da questão → resposta ("A".."E", 1..6, ou "X" para anulada).',
    example: { '1': 'C', '2': 'A', '3': 'X' },
  })
  @IsObject()
  answers: Record<string, string | number>;
}

export class BankPartDto {
  @ApiProperty({ example: 'a' })
  @Matches(/^[a-z0-9]{1,10}$/i, { message: 'Rótulo do subitem: a, b, c… (até 10 caracteres).' })
  partLabel: string;

  @ApiProperty({ enum: QuestionType })
  @IsEnum(QuestionType)
  @IsIn(Object.values(QuestionType).filter((t) => t !== QuestionType.COMPOSITE), { message: 'Subitem não pode ter subitens.' })
  type: QuestionType;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  stem: string;

  @ApiPropertyOptional({ type: () => [AlternativeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => AlternativeDto)
  alternatives?: AlternativeDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  answerData?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  explanation?: string;
}

/** Questão do banco em qualquer formato, com a origem completa. */
export class BankQuestionDto {
  @ApiProperty({ enum: QuestionType })
  @IsEnum(QuestionType)
  type: QuestionType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  subjectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  subject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  topicId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  topic?: string;

  @ApiProperty({ enum: QuestionDifficulty })
  @IsEnum(QuestionDifficulty)
  difficulty: QuestionDifficulty;

  @ApiPropertyOptional({ description: 'Edição (exame + ano). Define exame e ano da questão.' })
  @IsOptional()
  @IsUUID('4')
  examId?: string;

  @ApiPropertyOptional({ description: 'Caderno em que a questão aparece.' })
  @IsOptional()
  @IsUUID('4')
  paperId?: string;

  @ApiPropertyOptional({ description: 'Número original no caderno.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(9999)
  examNumber?: number;

  @ApiPropertyOptional({ description: 'Página do caderno.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(999)
  pageNumber?: number;

  @ApiProperty({ description: 'Enunciado em Markdown: fórmulas $…$, tabelas e imagens ![](asset:ID).' })
  @IsString()
  @MinLength(5)
  @MaxLength(12000)
  stem: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  explanation?: string;

  @ApiPropertyOptional({ enum: [QuestionSourceType.OFFICIAL, QuestionSourceType.AUTHORED, QuestionSourceType.LICENSED, QuestionSourceType.CONTRIBUTION] })
  @IsOptional()
  @IsIn([QuestionSourceType.OFFICIAL, QuestionSourceType.AUTHORED, QuestionSourceType.LICENSED, QuestionSourceType.CONTRIBUTION], {
    message: 'Origem: oficial, autoral, licenciada ou contribuição.',
  })
  sourceType?: QuestionSourceType;

  @ApiPropertyOptional({ example: 'FUVEST' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  sourceName?: string;

  @ApiPropertyOptional({ description: 'Documento de origem (PDF oficial, site da banca).' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceUrl?: string;

  @ApiPropertyOptional({ description: 'Licença ou autorização de uso.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  license?: string;

  @ApiPropertyOptional({ enum: QuestionAnswerStatus })
  @IsOptional()
  @IsEnum(QuestionAnswerStatus)
  answerStatus?: QuestionAnswerStatus;

  @ApiPropertyOptional({ type: () => [AlternativeDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => AlternativeDto)
  alternatives?: AlternativeDto[];

  @ApiPropertyOptional({ description: 'Gabarito dos formatos sem alternativas.' })
  @IsOptional()
  @IsObject()
  answerData?: Record<string, unknown>;

  @ApiPropertyOptional({ type: () => [BankPartDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => BankPartDto)
  parts?: BankPartDto[];
}

export class StatusChangeDto {
  @ApiProperty({ enum: QuestionStatus })
  @IsEnum(QuestionStatus)
  status: QuestionStatus;

  @ApiPropertyOptional({ description: 'Obrigatória ao rejeitar.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({ description: 'Contribuição de aluno: o revisor conferiu que a LUMINA pode publicar o conteúdo.' })
  @IsOptional()
  @IsBoolean()
  rightsChecked?: boolean;
}

export class MergeDto {
  @ApiProperty({ description: 'Questão que fica. A outra é arquivada apontando para ela.' })
  @IsUUID('4')
  keepId: string;
}

export class AssetUploadDto {
  @ApiProperty({ enum: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] })
  @IsIn(['image/png', 'image/jpeg', 'image/webp', 'image/gif'], { message: 'Envie PNG, JPEG, WebP ou GIF.' })
  mimeType: string;

  @ApiProperty({ description: 'Arquivo em base64 (até 2 MB).' })
  @IsString()
  @MaxLength(2_800_000, { message: 'A imagem passa de 2 MB.' })
  dataBase64: string;

  @ApiPropertyOptional({ description: 'Descrição para leitores de tela e para a IA.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  alt?: string;
}

export class BankImportDto {
  @ApiProperty({ type: () => [BankQuestionDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BankQuestionDto)
  questions: BankQuestionDto[];
}
