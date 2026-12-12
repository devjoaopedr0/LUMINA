import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionDifficulty } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { MAX_GENERATED_PER_REQUEST } from './question-generation.schema';

export class GenerateBankQuestionsDto {
  @ApiProperty({ description: 'Exame de referência de estilo (ENEM, FUVEST…).' })
  @IsUUID()
  seriesId: string;

  @ApiProperty()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  subject: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  topic?: string;

  @ApiPropertyOptional({ enum: QuestionDifficulty })
  @IsOptional()
  @IsEnum(QuestionDifficulty)
  difficulty?: QuestionDifficulty;

  @ApiProperty({ minimum: 1, maximum: MAX_GENERATED_PER_REQUEST })
  @IsInt()
  @Min(1)
  @Max(MAX_GENERATED_PER_REQUEST)
  count: number;
}
