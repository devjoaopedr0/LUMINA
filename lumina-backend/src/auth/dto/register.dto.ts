import { ApiProperty } from '@nestjs/swagger';
import { STUDY_TRACKS, type StudyTrack } from '../../users/study-tracks';
import { MAX_TEACHER_SUBJECTS, TEACHER_SUBJECTS } from '../../users/teacher-subjects';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  IsIn,
  IsOptional,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { CreateInstitutionDto } from '../../institutions/institutions.dto';

export class RegisterDto {
  @ApiProperty({
    description: 'Aceite ("Li e concordo") dos Termos de Uso e da Política de Privacidade.',
    example: true,
  })
  @Equals(true, { message: 'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.' })
  acceptTerms: boolean;

  @ApiProperty({ required: false, type: CreateInstitutionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateInstitutionDto)
  institution?: CreateInstitutionDto;
  @ApiProperty({ required: false, enum: ['STUDENT_INDEPENDENT', 'TEACHER'] })
  @IsOptional()
  @IsIn(['STUDENT_INDEPENDENT', 'TEACHER'])
  accountType?: 'STUDENT_INDEPENDENT' | 'TEACHER';

  @ApiProperty({ required: false, description: 'Conta do responsável por uma instituição: os dados dela entram na última etapa (POST /signup/institution).' })
  @IsOptional()
  @IsBoolean()
  asInstitution?: boolean;

  @ApiProperty({ required: false, description: 'Matéria lecionada. Preencher apenas ao cadastrar uma conta de professor.' })
  @IsOptional()
  @IsString()
  @IsIn(TEACHER_SUBJECTS)
  teacherSubject?: string;

  @ApiProperty({ required: false, type: [String], description: 'Matérias lecionadas (até 5). Só conta de professor.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_TEACHER_SUBJECTS, { message: `Escolha até ${MAX_TEACHER_SUBJECTS} matérias.` })
  @IsIn(TEACHER_SUBJECTS, { each: true, message: 'Escolha matérias da lista.' })
  teacherSubjects?: string[];

  @ApiProperty({ required: false, isArray: true, enum: STUDY_TRACKS, description: 'Trilhas de estudo (só aluno): os vestibulares que quer trilhar agora.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(STUDY_TRACKS.length)
  @IsIn(STUDY_TRACKS, { each: true, message: 'Escolha trilhas da lista.' })
  studyTracks?: StudyTrack[];

  @ApiProperty({ required: false, description: 'Nome do vestibular ou concurso quando a trilha é OUTRO.' })
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'Use até 80 caracteres.' })
  studyTrackOther?: string;

  @ApiProperty({ example: 'Maria Silva', description: 'Nome do usuário' })
  @IsString({ message: 'first_name deve ser um texto.' })
  @MinLength(2, { message: 'first_name deve ter pelo menos 2 caracteres.' })
  @MaxLength(80, { message: 'first_name deve ter no máximo 80 caracteres.' })
  firstName: string;

  @ApiProperty({ example: 'Silva', description: 'Sobrenome do usuário' })
  @IsString({ message: 'last_name deve ser um texto.' })
  @MinLength(2, { message: 'last_name deve ter pelo menos 2 caracteres.' })
  @MaxLength(80, { message: 'last_name deve ter no máximo 80 caracteres.' })
  lastName: string;

  @ApiProperty({ example: 'maria.silva', description: 'Nome de usuário único' })
  @IsString({ message: 'username deve ser um texto.' })
  @MinLength(3, { message: 'username deve ter pelo menos 3 caracteres.' })
  @MaxLength(30, { message: 'username deve ter no máximo 30 caracteres.' })
  @Matches(/^[a-z0-9_.]+$/, {
    message: 'username só pode conter letras minúsculas, números, "_" e ".".',
  })
  username: string;

  @ApiProperty({ example: 'maria@exemplo.com' })
  @IsEmail({}, { message: 'email deve ser um endereço de e-mail válido.' })
  @Matches(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, {
    message: 'email deve seguir o padrão nome@dominio.com.',
  })
  @MaxLength(254, { message: 'email deve ter no máximo 254 caracteres.' })
  email: string;

  @ApiProperty({ example: 'SenhaForte123', minLength: 8, maxLength: 72 })
  @IsString({ message: 'password deve ser um texto.' })
  @MinLength(8, { message: 'password deve ter pelo menos 8 caracteres.' })
  // bcrypt ignora silenciosamente bytes além do 72º; barrar aqui evita uma
  // senha "efetiva" truncada sem o usuário perceber.
  @MaxLength(72, { message: 'password deve ter no máximo 72 caracteres.' })
  password: string;
}
