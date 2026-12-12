import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { BankQuestionDto } from '../exam-bank/exam-bank.dto';
import { SOURCE_KINDS, type SourceKind } from './capture-rights';
import { CAPTURE_MIME_TYPES } from './capture-images';

export class CaptureImageDto {
  @ApiProperty({ description: 'Foto em base64 (com ou sem prefixo data:). Até 3 MB.' })
  @IsString()
  @MaxLength(4_200_000)
  dataBase64: string;

  @ApiPropertyOptional({ enum: [...CAPTURE_MIME_TYPES, 'image/jpg'] })
  @IsOptional()
  @IsIn([...CAPTURE_MIME_TYPES, 'image/jpg'])
  mimeType?: string;
}

export class ReorderImagesDto {
  @ApiProperty({ type: [String], description: 'Ids das páginas na nova ordem.' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @IsUUID('4', { each: true })
  imageIds: string[];
}

export class SourceDeclarationDto {
  @ApiProperty({ enum: SOURCE_KINDS })
  @IsIn(SOURCE_KINDS)
  kind: SourceKind;

  @ApiPropertyOptional({ example: 'FUVEST' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  institution?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1950)
  @Max(2100)
  year?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2)
  semester?: number;

  @ApiPropertyOptional({ example: '1ª fase' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  phase?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  subject?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(9999)
  originalNumber?: number;

  @ApiPropertyOptional({ example: 'Caderno azul' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  booklet?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true }, { message: 'Link da fonte inválido (comece com https://).' })
  @MaxLength(500)
  sourceUrl?: string;

  @ApiPropertyOptional({ description: 'Livro, apostila ou escola: título, autor, editora.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  details?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  authorshipDeclared?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  licenseAccepted?: boolean;
}

/** A questão conferida pelo aluno (mesmos campos do editor do banco, sem os de catálogo). */
export class CapturedQuestionDto extends BankQuestionDto {}
export class PartialCapturedQuestionDto extends PartialType(CapturedQuestionDto) {}

export class SaveCaptureDto {
  @ApiProperty({ type: () => CapturedQuestionDto })
  @ValidateNested()
  @Type(() => CapturedQuestionDto)
  question: CapturedQuestionDto;

  @ApiProperty({ type: () => SourceDeclarationDto })
  @ValidateNested()
  @Type(() => SourceDeclarationDto)
  source: SourceDeclarationDto;
}

export class UpdatePrivateQuestionDto {
  @ApiPropertyOptional({ type: () => PartialCapturedQuestionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PartialCapturedQuestionDto)
  question?: PartialCapturedQuestionDto;

  @ApiPropertyOptional({ type: () => SourceDeclarationDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SourceDeclarationDto)
  source?: SourceDeclarationDto;
}

export class FigureUploadDto {
  @ApiProperty({ description: 'Figura recortada da foto, em base64. Até 3 MB.' })
  @IsString()
  @MaxLength(4_200_000)
  dataBase64: string;

  @ApiPropertyOptional({ description: 'Descrição para leitores de tela.' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  alt?: string;
}

export class PublicationRequestDto {
  @ApiPropertyOptional({ type: () => SourceDeclarationDto, description: 'Atualiza a origem declarada antes de enviar.' })
  @IsOptional()
  @ValidateNested()
  @Type(() => SourceDeclarationDto)
  source?: SourceDeclarationDto;

  @ApiPropertyOptional({ description: 'O aluno viu as possíveis duplicatas e quer enviar mesmo assim.' })
  @IsOptional()
  @IsBoolean()
  acknowledgeDuplicates?: boolean;
}

export const REPORT_REASONS = ['INCORRECT', 'INAPPROPRIATE', 'COPYRIGHT', 'DUPLICATE', 'CORRECTION', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export class ContentReportDto {
  @ApiProperty({ enum: REPORT_REASONS })
  @IsIn(REPORT_REASONS)
  reason: ReportReason;

  @ApiPropertyOptional({ description: 'O que está errado ou a correção sugerida.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  details?: string;
}

export class SolutionDto {
  @ApiProperty({ description: 'Resolução passo a passo, em Markdown com fórmulas $…$.' })
  @IsString()
  @MinLength(20, { message: 'Escreva a resolução com pelo menos 20 caracteres.' })
  @MaxLength(20000)
  content: string;

  @ApiPropertyOptional({ example: 'Por regra de três' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  method?: string;

  @ApiPropertyOptional({ description: 'Anexa uma cópia do seu quadro branco desta questão.' })
  @IsOptional()
  @IsBoolean()
  includeWhiteboard?: boolean;
}

export class ModerateReportDto {
  @ApiProperty({ enum: ['RESOLVED', 'DISMISSED'] })
  @IsIn(['RESOLVED', 'DISMISSED'])
  status: 'RESOLVED' | 'DISMISSED';

  @ApiPropertyOptional({ enum: ['HIDE', 'REMOVE', 'RESTORE'], description: 'O que fazer com a resolução denunciada.' })
  @IsOptional()
  @IsIn(['HIDE', 'REMOVE', 'RESTORE'])
  solutionAction?: 'HIDE' | 'REMOVE' | 'RESTORE';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class ListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(30)
  status?: string;
}
