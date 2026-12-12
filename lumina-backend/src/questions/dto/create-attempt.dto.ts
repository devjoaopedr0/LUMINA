import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsObject, IsOptional, Max, Min } from 'class-validator';

export class CreateAttemptDto {
  @ApiPropertyOptional({
    description: 'Múltipla escolha: posição da alternativa escolhida (1 = A, 2 = B, 3 = C, ...).',
    example: 3,
  })
  @IsOptional()
  @IsInt({ message: 'selectedPosition deve ser um número inteiro.' })
  @Min(1, { message: 'selectedPosition deve ser maior ou igual a 1.' })
  @Max(6, { message: 'selectedPosition deve ser menor ou igual a 6.' })
  selectedPosition?: number;

  @ApiPropertyOptional({
    description:
      'Demais formatos: { answers: boolean[] } (V/F), { sum } (somatório), { value } (numérica), { text } (curta ou discursiva).',
  })
  @IsOptional()
  @IsObject({ message: 'response deve ser um objeto.' })
  response?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Tempo gasto na resposta, em segundos. Alimenta as análises de desempenho.',
    example: 42,
  })
  @IsOptional()
  @IsInt({ message: 'timeSpent deve ser um número inteiro (segundos).' })
  @Min(0, { message: 'timeSpent deve ser maior ou igual a 0.' })
  @Max(3600, { message: 'timeSpent deve ser menor ou igual a 3600.' })
  timeSpent?: number;
}

/** Autoavaliação da discursiva: o aluno compara com a resposta esperada. */
export class SelfAssessmentDto {
  @ApiProperty({ enum: [0, 0.5, 1], description: '0 = errei, 0,5 = acertei em parte, 1 = acertei.' })
  @IsIn([0, 0.5, 1], { message: 'score deve ser 0, 0.5 ou 1.' })
  score: number;
}
