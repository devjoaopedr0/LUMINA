import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

import { SISU_MODALITIES } from '../../cutoffs/sisu-modality';
import { STUDY_TRACKS, type StudyTrack } from '../study-tracks';

const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  firstName?: string;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  lastName?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MinLength(3)
  @MaxLength(30)
  @Matches(/^[a-zA-Z0-9._-]+$/, {
    message: 'username deve conter apenas letras, números, ponto, hífen ou underline',
  })
  username?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @Matches(/^(https?:\/\/|data:image\/(?:jpeg|png|webp);base64,)/, {
    message: 'avatarUrl deve ser uma URL http(s) ou uma imagem enviada pelo perfil',
  })
  @MaxLength(100000)
  avatarUrl?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @Matches(/^\+?[0-9 ()-]{8,20}$/, { message: 'telefone inválido' })
  phone?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsDateString({}, { message: 'data de nascimento inválida' })
  birthDate?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(500)
  bio?: string | null;

  @IsOptional()
  @IsIn(['FUNDAMENTAL_II', 'ENSINO_MEDIO', 'CURSINHO', 'SUPERIOR', 'OUTRO'])
  educationLevel?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(9)
  schoolYear?: number | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  schoolName?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  desiredCourse?: string | null;

  /** Trilhas de estudo (ENEM, FUVEST…, OUTRO), uma ou mais. Lista vazia apaga. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(STUDY_TRACKS.length)
  @IsIn(STUDY_TRACKS, { each: true, message: 'Escolha trilhas da lista.' })
  studyTracks?: StudyTrack[];

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(80)
  studyTrackOther?: string | null;

  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @MaxLength(120)
  targetUniversity?: string | null;

  /** Modalidade de concorrência no Sisu: escolhe qual nota de corte vira a
   *  meta do aluno. Vazio volta para ampla concorrência. */
  @IsOptional()
  @Transform(emptyToNull)
  @IsIn(SISU_MODALITIES)
  sisuModality?: string | null;

  @IsOptional()
  @IsIn(['MANHA', 'TARDE', 'NOITE', 'FLEXIVEL'])
  preferredStudyPeriod?: string | null;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(180)
  studySessionMinutes?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  weeklyStudyDays?: number | null;
}
