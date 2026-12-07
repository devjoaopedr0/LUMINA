import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class CreateLevelingPlanDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Aluno do nivelamento (professor). Sem valor: o próprio usuário.' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Assunto. Sem valor: o assunto mais fraco do aluno (nivelamento automático).' })
  @IsOptional()
  @IsUUID()
  topicId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Restringe o nivelamento automático a uma matéria.' })
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Turma em que o professor acompanha o aluno.' })
  @IsOptional()
  @IsUUID()
  classId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Alerta pedagógico que originou o nivelamento.' })
  @IsOptional()
  @IsUUID()
  alertId?: string;
}

export class ListLevelingPlansQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra um aluno das turmas do professor.' })
  @IsOptional()
  @IsUUID()
  studentId?: string;
}

export class CreateLevelingTrackDto {
  @ApiProperty({ format: 'uuid', description: 'Matéria da trilha.' })
  @IsUUID()
  subjectId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Aluno (professor). Sem valor: o próprio usuário.' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Turma em que o professor acompanha o aluno.' })
  @IsOptional()
  @IsUUID()
  classId?: string;
}

export class DiagnosisQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Aluno das turmas do professor. Sem valor: o próprio usuário.' })
  @IsOptional()
  @IsUUID()
  studentId?: string;
}
