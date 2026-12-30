import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsObject, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { ACCENTS, COMPANIONS, DASHBOARD_BLOCKS, MAX_COMPANION_NAME, MAX_FAVORITES, TEXT_SIZES, THEMES, type UserPreferences } from '../preferences';

export class CompanionDto {
  @ApiProperty({ enum: COMPANIONS }) @IsIn(COMPANIONS)
  kind!: (typeof COMPANIONS)[number];

  @ApiProperty({ maxLength: MAX_COMPANION_NAME })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString() @MinLength(1) @MaxLength(MAX_COMPANION_NAME)
  name!: string;
}

export class UpdatePreferencesDto implements UserPreferences {
  @ApiPropertyOptional({ enum: THEMES }) @IsOptional() @IsIn(THEMES)
  theme?: (typeof THEMES)[number];

  @ApiPropertyOptional({ enum: ACCENTS }) @IsOptional() @IsIn(ACCENTS)
  accent?: (typeof ACCENTS)[number];

  @ApiPropertyOptional({ enum: TEXT_SIZES }) @IsOptional() @IsIn(TEXT_SIZES)
  textSize?: (typeof TEXT_SIZES)[number];

  @ApiPropertyOptional({ type: [String], description: 'Telas do menu fixadas no topo.' })
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_FAVORITES) @ArrayUnique() @IsString({ each: true })
  @MaxLength(60, { each: true }) @Matches(/^\/app\/[a-z-]+(\/[a-z-]+)*$/, { each: true })
  favorites?: string[];

  @ApiPropertyOptional({ enum: DASHBOARD_BLOCKS, isArray: true })
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(DASHBOARD_BLOCKS, { each: true })
  blockOrder?: (typeof DASHBOARD_BLOCKS)[number][];

  @ApiPropertyOptional({ enum: DASHBOARD_BLOCKS, isArray: true })
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(DASHBOARD_BLOCKS, { each: true })
  hiddenBlocks?: (typeof DASHBOARD_BLOCKS)[number][];

  @ApiPropertyOptional({ type: CompanionDto })
  @IsOptional() @IsObject() @ValidateNested() @Type(() => CompanionDto)
  companion?: CompanionDto;
}
