import { Body, Controller, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { UserWithProfile } from '../users/users.repository';
import { EmailCampaignsService } from './email-campaigns.service';
import { EmailPreferencesService } from './email-preferences.service';
import { CampaignDto, UnsubscribeDto, UpdateEmailPreferencesDto } from './email.dto';

@ApiTags('email')
@Controller('email')
export class EmailController {
  constructor(
    private readonly preferences: EmailPreferencesService,
    private readonly campaigns: EmailCampaignsService,
  ) {}

  @Get('preferences')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Minhas preferências de e-mail (só os não essenciais).' })
  get(@CurrentUser() user: UserWithProfile) {
    return this.preferences.get(user.id);
  }

  @Patch('preferences')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Muda as preferências de e-mail. Os essenciais não podem ser desligados.' })
  update(@CurrentUser() user: UserWithProfile, @Body() dto: UpdateEmailPreferencesDto) {
    return this.preferences.update(user.id, dto);
  }

  // POST, e não GET: antivírus e programas de e-mail abrem os links sozinhos.
  @Post('unsubscribe')
  @HttpCode(200)
  @ApiOperation({ summary: 'Descadastro pelo link do e-mail, sem login.' })
  unsubscribe(@Body() dto: UnsubscribeDto) {
    return this.preferences.unsubscribe(dto.token, dto.all === true);
  }

  @Post('campaigns')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: '(Admin) Simula ou envia um comunicado para quem autorizou.' })
  campaign(@CurrentUser() user: UserWithProfile, @Body() dto: CampaignDto) {
    return this.campaigns.publish(user.id, dto);
  }
}
