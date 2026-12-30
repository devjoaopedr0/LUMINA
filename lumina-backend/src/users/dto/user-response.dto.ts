import { ApiProperty } from '@nestjs/swagger';
import { Exclude, Expose } from 'class-transformer';

/**
 * Formato público de um usuário. @Exclude() na classe + @Expose() por campo
 * é uma allowlist: qualquer campo novo adicionado no futuro (ex: um dado
 * sensível vindo do Prisma) fica oculto por padrão, a menos que seja
 * explicitamente exposto aqui. Nunca expõe password_hash.
 * Usado junto com o ClassSerializerInterceptor global (ver main.ts).
 */
@Exclude()
export class UserResponseDto {
  @Expose()
  @ApiProperty({ enum: ['STUDENT_INDEPENDENT', 'STUDENT_INSTITUTION', 'TEACHER', 'COORDINATOR', 'DIRECTOR', 'ADMIN'] })
  accountType: string;

  @Expose()
  @ApiProperty({ nullable: true })
  teacherSubject: string | null;

  @Expose()
  @ApiProperty({ type: [String], description: 'Todas as matérias do professor (a primeira é a principal).' })
  teacherSubjects: string[];
  @Expose()
  @ApiProperty()
  id: string;

  @Expose()
  @ApiProperty()
  email: string;

  @Expose()
  @ApiProperty()
  emailVerified: boolean;

  @Expose()
  @ApiProperty({ nullable: true, description: 'Etapa em que o cadastro parou (PLAN, COURSE, TRACKS, UNIVERSITY, SUBJECTS, INSTITUTION); null = concluído.' })
  signupStep: string | null;

  @Expose()
  @ApiProperty()
  status: string;

  @Expose()
  @ApiProperty({ nullable: true })
  lastLogin: Date | null;

  @Expose()
  @ApiProperty()
  createdAt: Date;

  @Expose()
  @ApiProperty({
    description:
      'false quando a conta foi criada via login social (Google) e ainda não tem uma senha local definida.',
  })
  hasPassword: boolean;

  @Expose()
  @ApiProperty({ nullable: true })
  firstName: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  lastName: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  username: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  avatarUrl: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  phone: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  birthDate: Date | null;

  @Expose()
  @ApiProperty({ nullable: true })
  bio: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  educationLevel: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  schoolYear: number | null;

  @Expose()
  @ApiProperty({ nullable: true })
  schoolName: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  desiredCourse: string | null;

  @Expose()
  @ApiProperty({ type: [String], description: 'Trilhas de estudo: ENEM, FUVEST, UNICAMP, UNESP, UERJ, OUTRO.' })
  studyTracks: string[];

  @Expose()
  @ApiProperty({ nullable: true })
  studyTrackOther: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  targetUniversity: string | null;

  @Expose()
  @ApiProperty({ nullable: true, description: 'Modalidade de concorrência no Sisu (AC, LB_PPI...)' })
  sisuModality: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  preferredStudyPeriod: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  studySessionMinutes: number | null;

  @Expose()
  @ApiProperty({ nullable: true })
  weeklyStudyDays: number | null;

  @Expose()
  @ApiProperty({ nullable: true, description: 'Versão dos Termos aceita.' })
  termsVersion: string | null;

  @Expose()
  @ApiProperty({ nullable: true })
  termsAcceptedAt: Date | null;

  @Expose()
  @ApiProperty({ description: 'false = precisa aceitar a versão vigente dos Termos antes de usar o app.' })
  termsCurrent: boolean;

  constructor(partial: Partial<UserResponseDto>) {
    Object.assign(this, partial);
  }
}
