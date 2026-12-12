import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';
import { YOUTUBE_ID } from './whiteboard-rules';

export class WhiteboardTargetQueryDto {
  @ApiProperty({ enum: ['QUESTION', 'VIDEO'] })
  @IsIn(['QUESTION', 'VIDEO'])
  kind!: 'QUESTION' | 'VIDEO';

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((o: WhiteboardTargetQueryDto) => o.kind === 'QUESTION')
  @IsUUID()
  questionId?: string;

  @ApiPropertyOptional({ description: 'Id do vídeo no YouTube.' })
  @ValidateIf((o: WhiteboardTargetQueryDto) => o.kind === 'VIDEO')
  @Matches(YOUTUBE_ID, { message: 'Vídeo inválido.' })
  videoId?: string;
}

export class SaveWhiteboardDto extends WhiteboardTargetQueryDto {
  @ApiPropertyOptional({ description: 'Título (o da videoaula; na questão, o assunto).' })
  @IsOptional() @IsString() @MinLength(1) @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Assunto da videoaula, para achar a anotação depois.' })
  @IsOptional() @IsUUID()
  topicId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Tentativa feita com o quadro aberto.' })
  @IsOptional() @IsUUID()
  attemptId?: string;

  @ApiProperty({ description: 'Cena do Excalidraw: { elements, appState }.' })
  @IsObject()
  scene!: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'Momentos da aula: [{ seconds, label }].' })
  @IsOptional()
  timestamps?: unknown;

  @ApiPropertyOptional({ description: 'Versão que o app tinha ao editar (0 = quadro novo). Diferente da gravada: 409.' })
  @Type(() => Number) @IsInt() @Min(0)
  baseVersion!: number;
}
