import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { PreferencesService } from './preferences.service';
import { UserWithProfile } from './users.repository';

@ApiTags('users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users/me/preferences')
export class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}

  @Get()
  @ApiOperation({ summary: 'Minha LUMINA: aparência, menu, painel e personagem.' })
  get(@CurrentUser() user: UserWithProfile) {
    return this.preferences.get(user.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Muda só as preferências enviadas.' })
  update(@CurrentUser() user: UserWithProfile, @Body() dto: UpdatePreferencesDto) {
    return this.preferences.update(user.id, dto);
  }
}
