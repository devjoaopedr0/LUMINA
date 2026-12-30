import { ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionDifficulty, QuestionSourceType, QuestionStatus, QuestionType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsIn,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** "a,b,c" (ou ?x=a&x=b) vira lista sem vazios nem repetidos. */
const csv = ({ value }: { value: unknown }) => {
  const parts = (Array.isArray(value) ? value : [value]).flatMap((v) => String(v ?? '').split(',')).map((v) => v.trim()).filter(Boolean);
  return parts.length ? [...new Set(parts)] : undefined;
};

/** Filtros de ordenação aceitos em GET /questions. */
export const QUESTION_SORTS = ['newest', 'oldest', 'year_desc', 'year_asc'] as const;
export type QuestionSort = (typeof QUESTION_SORTS)[number];

/** Query de listagem: filtros combináveis (AND) + ordenação + paginação.
 * Filtros de texto (subject, topic, exam) fazem busca parcial sem diferenciar
 * maiúsculas, estilo QConcursos. */
export class QueryQuestionsDto {
  @ApiPropertyOptional({ description: 'Busca palavras no enunciado da questão.' })
  @IsOptional() @IsString() @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ description: 'Habilidade da Matriz de Referência do ENEM (ex.: MT-H17).' })
  @IsOptional() @Matches(/^(LC|CH|CN|MT)-H([1-9]|[12][0-9]|30)$/, { message: 'enemSkill deve ser como MT-H17.' })
  enemSkill?: string;

  @ApiPropertyOptional({ description: 'Área do ENEM das questões já classificadas por habilidade.', enum: ['LC', 'CH', 'CN', 'MT'] })
  @IsOptional() @IsIn(['LC', 'CH', 'CN', 'MT'])
  enemArea?: 'LC' | 'CH' | 'CN' | 'MT';

  @ApiPropertyOptional({ description: 'Número exato da questão na prova.' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(9999)
  examNumber?: number;
  @ApiPropertyOptional({ description: 'Filtra por matéria (busca parcial).' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  subject?: string;

  @ApiPropertyOptional({ description: 'Filtra por conteúdo/tópico (busca parcial).' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  topic?: string;

  @ApiPropertyOptional({ description: 'Filtra por disciplina cadastrada (UUID de /subjects).' })
  @IsOptional()
  @IsUUID('4', { message: 'subjectId deve ser um UUID válido.' })
  subjectId?: string;

  @ApiPropertyOptional({ description: 'Filtra por assunto cadastrado (UUID de /subjects/:id/topics).' })
  @IsOptional()
  @IsUUID('4', { message: 'topicId deve ser um UUID válido.' })
  topicId?: string;

  @ApiPropertyOptional({ enum: QuestionDifficulty, description: 'Filtra por dificuldade.' })
  @IsOptional()
  @IsEnum(QuestionDifficulty, { message: 'difficulty deve ser FACIL, MEDIA ou DIFICIL.' })
  difficulty?: QuestionDifficulty;

  @ApiPropertyOptional({ description: 'Filtra por exame/vestibular (busca parcial).' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  exam?: string;

  @ApiPropertyOptional({ description: 'Filtra por prova cadastrada (UUID de /exams).' })
  @IsOptional()
  @IsUUID('4', { message: 'examId deve ser um UUID válido.' })
  examId?: string;

  @ApiPropertyOptional({ description: 'Filtra por ano da prova.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1970)
  @Max(2100)
  year?: number;

  @ApiPropertyOptional({ enum: QuestionSourceType, description: 'Filtra pela origem da questão.' })
  @IsOptional()
  @IsEnum(QuestionSourceType, {
    message: 'sourceType deve ser OFFICIAL, PARTNER, GENERATED ou IMPORTED.',
  })
  sourceType?: QuestionSourceType;

  @ApiPropertyOptional({ description: 'Só as questões que o próprio professor adaptou.' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  adapted?: boolean;

  @ApiPropertyOptional({ enum: QuestionType, description: 'Formato da questão.' })
  @IsOptional()
  @IsEnum(QuestionType, { message: 'type inválido.' })
  type?: QuestionType;

  @ApiPropertyOptional({ enum: QuestionStatus, description: 'Publicação. Só quem gerencia o banco vê outros além de PUBLISHED.' })
  @IsOptional()
  @IsEnum(QuestionStatus, { message: 'status inválido.' })
  status?: QuestionStatus;

  @ApiPropertyOptional({ description: 'Banca organizadora (GET /exam-bank/boards).' })
  @IsOptional()
  @IsUUID('4', { message: 'boardId deve ser um UUID válido.' })
  boardId?: string;

  @ApiPropertyOptional({ description: 'Exame (ENEM, FUVEST, UERJ…).' })
  @IsOptional()
  @IsUUID('4', { message: 'seriesId deve ser um UUID válido.' })
  seriesId?: string;

  // Várias opções de uma vez (separadas por vírgula). Somam-se aos filtros
  // de uma opção só acima, que continuam valendo para quem já os usa.
  @ApiPropertyOptional({ description: 'Matérias (ids separados por vírgula).' })
  @IsOptional()
  @Transform(csv)
  @ArrayMaxSize(30)
  @IsUUID('4', { each: true, message: 'subjectIds deve ter UUIDs válidos.' })
  subjectIds?: string[];

  @ApiPropertyOptional({ description: 'Dificuldades (FACIL,MEDIA,DIFICIL).' })
  @IsOptional()
  @Transform(csv)
  @ArrayMaxSize(3)
  @IsEnum(QuestionDifficulty, { each: true, message: 'difficulties deve ter FACIL, MEDIA ou DIFICIL.' })
  difficulties?: QuestionDifficulty[];

  @ApiPropertyOptional({ description: 'Exames por nome (ENEM,FUVEST).' })
  @IsOptional()
  @Transform(csv)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  exams?: string[];

  @ApiPropertyOptional({ description: 'Anos da prova (2023,2024).' })
  @IsOptional()
  @Transform((arg) => csv(arg)?.map(Number))
  @ArrayMaxSize(30)
  @IsInt({ each: true, message: 'years deve ter anos válidos.' })
  @Min(1900, { each: true })
  @Max(2100, { each: true })
  years?: number[];

  @ApiPropertyOptional({ description: 'Formatos (MULTIPLE_CHOICE,…).' })
  @IsOptional()
  @Transform(csv)
  @ArrayMaxSize(10)
  @IsEnum(QuestionType, { each: true, message: 'types inválido.' })
  types?: QuestionType[];

  @ApiPropertyOptional({ description: 'Bancas (ids separados por vírgula).' })
  @IsOptional()
  @Transform(csv)
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true, message: 'boardIds deve ter UUIDs válidos.' })
  boardIds?: string[];

  @ApiPropertyOptional({
    enum: QUESTION_SORTS,
    default: 'newest',
    description: 'Ordenação: newest/oldest por criação, year_desc/year_asc por ano da prova.',
  })
  @IsOptional()
  @IsEnum(QUESTION_SORTS, { message: 'sort inválido.' })
  sort?: QuestionSort;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
