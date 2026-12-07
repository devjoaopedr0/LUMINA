import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserWithProfile } from '../users/users.repository';
import { SaveWhiteboardDto, WhiteboardTargetQueryDto } from './whiteboards.dto';
import { WhiteboardsService } from './whiteboards.service';

@ApiTags('whiteboards')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('whiteboards')
export class WhiteboardsController {
  constructor(private readonly service: WhiteboardsService) {}

  @Get()
  @ApiOperation({ summary: 'Minhas anotações do quadro branco (sem o desenho).' })
  list(@CurrentUser() user: UserWithProfile) {
    return this.service.list(user.id);
  }

  @Get('target')
  @ApiOperation({ summary: 'O quadro de uma questão ou videoaula (null se ainda não existe).' })
  async target(@CurrentUser() user: UserWithProfile, @Query() query: WhiteboardTargetQueryDto) {
    return { note: await this.service.get(user.id, query) };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Uma anotação, com o desenho.' })
  get(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getById(user.id, id);
  }

  @Put()
  @ApiOperation({ summary: 'Salva o quadro de uma questão ou videoaula (409 se outra aba salvou antes).' })
  save(@CurrentUser() user: UserWithProfile, @Body() dto: SaveWhiteboardDto) {
    return this.service.save(user.id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Apaga uma anotação.' })
  async remove(@CurrentUser() user: UserWithProfile, @Param('id', ParseUUIDPipe) id: string) {
    await this.service.remove(user.id, id);
  }
}
