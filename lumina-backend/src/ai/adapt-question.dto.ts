import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionDifficulty } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { ADAPTATION_GOALS, ADAPTATION_NOTE_MAX, SAVED_GOALS, type AdaptationGoal, type SavedGoal } from './adapt-question';

export class AdaptQuestionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'questionId deve ser um UUID válido.' })
  questionId!: string;

  @ApiProperty({ enum: ADAPTATION_GOALS })
  @IsIn(ADAPTATION_GOALS, { message: 'Escolha o tipo de adaptação.' })
  goal!: AdaptationGoal;

  @ApiPropertyOptional({ maxLength: ADAPTATION_NOTE_MAX, description: 'Preferência de conteúdo. Não é gravada.' })
  @IsOptional()
  @IsString()
  @MaxLength(ADAPTATION_NOTE_MAX)
  note?: string;
}

export class AdaptedAlternativeDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(1500)
  text!: string;

  @ApiProperty()
  @IsBoolean()
  isCorrect!: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  explanation?: string;
}

/** A versão que o professor conferiu (e pode ter editado). */
export class SaveAdaptedQuestionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4', { message: 'questionId deve ser um UUID válido.' })
  questionId!: string;

  @ApiProperty({ enum: SAVED_GOALS })
  @IsIn(SAVED_GOALS, { message: 'Escolha o tipo de adaptação.' })
  goal!: SavedGoal;

  @ApiProperty({ enum: QuestionDifficulty })
  @IsEnum(QuestionDifficulty)
  difficulty!: QuestionDifficulty;

  @ApiProperty()
  @IsString()
  @MinLength(12, { message: 'O enunciado está curto demais.' })
  @MaxLength(12_000)
  stem!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(6000)
  explanation!: string;

  @ApiProperty({ type: [AdaptedAlternativeDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => AdaptedAlternativeDto)
  alternatives!: AdaptedAlternativeDto[];
}
