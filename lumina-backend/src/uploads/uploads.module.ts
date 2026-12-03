import { Body, Controller, HttpCode, Module, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { MAX_LARGE_BODY_BYTES } from '../common/large-bodies';
import { UserWithProfile } from '../users/users.repository';
import { UploadBodyInterceptor } from './upload-body.interceptor';
import { UploadsService } from './uploads.service';

export class StartUploadDto {
  @ApiProperty({ description: 'Rota que vai usar o conteúdo.', example: '/materials' })
  @IsString()
  @MaxLength(200)
  target!: string;

  @ApiProperty({ description: 'Tamanho total do corpo, em bytes.' })
  @IsInt()
  @Min(1)
  @Max(MAX_LARGE_BODY_BYTES)
  totalBytes!: number;
}

/** Envio em partes (ver upload-rules.ts). */
@ApiTags('uploads')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post()
  @ApiOperation({ summary: 'Começa um envio em partes.' })
  start(@CurrentUser() user: UserWithProfile, @Body() dto: StartUploadDto) {
    return this.uploads.start(user.id, dto.target, dto.totalBytes);
  }

  // O corpo vem de `@Req()`: são bytes, e não um DTO para validar.
  @Put(':id/parts/:index')
  @HttpCode(204)
  @ApiOperation({ summary: 'Envia uma parte (application/octet-stream).' })
  part(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string, @Param('index', ParseIntPipe) index: number, @Req() request: Request) {
    return this.uploads.savePart(user.id, id, index, request.body);
  }
}

@Module({
  controllers: [UploadsController],
  providers: [UploadsService, { provide: APP_INTERCEPTOR, useClass: UploadBodyInterceptor }],
  exports: [UploadsService],
})
export class UploadsModule {}
