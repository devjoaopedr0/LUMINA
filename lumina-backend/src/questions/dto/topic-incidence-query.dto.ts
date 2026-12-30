import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class TopicIncidenceQueryDto {
  @ApiProperty({ example: 'ENEM', description: 'Nome da prova, como em GET /public/exam-coverage.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  exam!: string;
}
