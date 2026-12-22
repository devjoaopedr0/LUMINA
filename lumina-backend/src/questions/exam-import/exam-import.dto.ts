import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUrl, Max, MaxLength, Min } from 'class-validator';
import { MAX_EXAM_PAGES, MAX_PAGE_TEXT } from './exam-page-schema';

export class StartImportDto {
  @ApiProperty({ description: 'Páginas do PDF.' })
  @IsInt()
  @Min(1)
  @Max(MAX_EXAM_PAGES)
  totalPages: number;

  @ApiPropertyOptional({ description: 'Link oficial de onde o PDF foi baixado.' })
  @IsOptional()
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(500)
  sourceUrl?: string;

  @ApiPropertyOptional({ description: 'Nome do arquivo enviado.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  fileName?: string;
}

export class PageUploadDto {
  @ApiProperty({ description: 'Imagem da página em JPEG (base64, com ou sem o prefixo data:).' })
  @IsString()
  @MaxLength(4_000_000)
  dataBase64: string;

  @ApiProperty({ enum: ['image/jpeg'] })
  @IsIn(['image/jpeg'])
  mimeType: 'image/jpeg';

  @ApiPropertyOptional({ description: 'Texto extraído do PDF na página (vazio em PDF escaneado).' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_PAGE_TEXT * 2)
  text?: string;

  @ApiProperty()
  @IsInt()
  @Min(100)
  @Max(6000)
  width: number;

  @ApiProperty()
  @IsInt()
  @Min(100)
  @Max(8000)
  height: number;
}

export class ExamFigureUploadDto {
  @ApiProperty({ description: 'N do marcador [Figura N] no enunciado.' })
  @IsInt()
  @Min(1)
  @Max(20)
  index: number;

  @ApiProperty({ description: 'Figura recortada da página (PNG ou JPEG, base64).' })
  @IsString()
  @MaxLength(3_000_000)
  dataBase64: string;

  @ApiProperty({ enum: ['image/png', 'image/jpeg', 'image/webp'] })
  @IsIn(['image/png', 'image/jpeg', 'image/webp'])
  mimeType: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  alt?: string;

  @ApiPropertyOptional({
    description: 'Onde a figura entra quando a leitura não marcou lugar para ela: STEM (enunciado) ou a letra da alternativa. Sem isto, vale o marcador [Figura N].',
    enum: ['STEM', 'A', 'B', 'C', 'D', 'E', 'F'],
  })
  @IsOptional()
  @IsIn(['STEM', 'A', 'B', 'C', 'D', 'E', 'F'])
  target?: 'STEM' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
}

export class AnswerKeyReadDto {
  @ApiProperty({ description: 'Páginas do gabarito em JPEG (data URL), na ordem.' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @IsString({ each: true })
  @MaxLength(1_300_000, { each: true })
  images: string[];
}
