import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

/**
 * Corpo de POST /auth/refresh e /auth/logout. Vazio no app atual, que manda a
 * sessão no cookie HttpOnly; preenchido por versões antigas do app.
 */
export class RefreshTokenDto {
  @ApiProperty({ required: false, description: 'Refresh token (só versões antigas do app; o atual usa o cookie).' })
  @IsOptional()
  @IsString({ message: 'refreshToken deve ser um texto.' })
  @IsNotEmpty({ message: 'refreshToken é obrigatório.' })
  refreshToken?: string;
}
