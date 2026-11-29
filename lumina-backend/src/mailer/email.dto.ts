import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/**
 * Usa o valor original: a conversão automática do app transforma o texto
 * "false" em true, e aqui isso religaria e-mails ou dispararia um envio.
 */
const rawBoolean = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => obj[key];

/** Só o que é opcional: campo de e-mail essencial não existe e é recusado (400). */
export class UpdateEmailPreferencesDto {
  @ApiPropertyOptional() @IsOptional() @Transform(rawBoolean) @IsBoolean()
  studyUpdates?: boolean;

  @ApiPropertyOptional() @IsOptional() @Transform(rawBoolean) @IsBoolean()
  reviewReminders?: boolean;

  @ApiPropertyOptional() @IsOptional() @Transform(rawBoolean) @IsBoolean()
  weeklySummary?: boolean;

  @ApiPropertyOptional() @IsOptional() @Transform(rawBoolean) @IsBoolean()
  reengagement?: boolean;

  @ApiPropertyOptional() @IsOptional() @Transform(rawBoolean) @IsBoolean()
  productNews?: boolean;

  @ApiPropertyOptional() @IsOptional() @Transform(rawBoolean) @IsBoolean()
  promotions?: boolean;
}

export class UnsubscribeDto {
  @ApiProperty() @IsString() @MaxLength(200)
  token!: string;

  @ApiPropertyOptional({ description: 'true = todos os não essenciais; senão, só o tipo do link.' })
  @IsOptional() @Transform(rawBoolean) @IsBoolean()
  all?: boolean;
}

export class CampaignDto {
  @ApiProperty({ enum: ['product_news', 'promotion'] })
  @IsIn(['product_news', 'promotion'])
  kind!: 'product_news' | 'promotion';

  @ApiProperty({ maxLength: 150 })
  @Transform(trim) @IsString() @MinLength(5) @MaxLength(150) @Matches(/^[^\r\n]*$/)
  subject!: string;

  @ApiProperty({ maxLength: 150 })
  @Transform(trim) @IsString() @MinLength(5) @MaxLength(150)
  title!: string;

  @ApiProperty({ description: 'Texto simples; linha em branco separa parágrafos.' })
  @Transform(trim) @IsString() @MinLength(20) @MaxLength(5000)
  body!: string;

  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(40)
  ctaLabel?: string;

  @ApiPropertyOptional({ description: 'Caminho interno, ex.: /app/simulados' })
  @IsOptional() @IsString() @MaxLength(200) @Matches(/^\/(?![/\\])[\w\-/?=&.%]*$/)
  ctaPath?: string;

  @ApiPropertyOptional({ default: true, description: 'Só envia de verdade com false.' })
  @IsOptional() @Transform(rawBoolean) @IsBoolean()
  dryRun?: boolean;
}
