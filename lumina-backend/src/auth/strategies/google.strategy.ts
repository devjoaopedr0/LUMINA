import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy, StrategyOptions } from 'passport-google-oauth20';
import { UserWithProfile } from '../../users/users.repository';
import { AuthService } from '../auth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      clientID: configService.get<string>('GOOGLE_CLIENT_ID') as string,
      clientSecret: configService.get<string>('GOOGLE_CLIENT_SECRET') as string,
      callbackURL: configService.get<string>('GOOGLE_CALLBACK_URL') as string,
      scope: ['email', 'profile'],
      // session não está nos tipos do @types/passport-google-oauth20, mas é
      // suportado pelo passport-oauth2 em runtime.
      session: false,
    } as StrategyOptions & { session: false });
  }

  /** Passport já trocou o "code" do Google pelo profile aqui — não lidamos
   * com o handshake OAuth manualmente. `profile` é o retorno da Google
   * People API para o escopo email+profile.
   * O usuário sai pelo retorno, e a falha por exceção: o Nest chama o `done`
   * do Passport com o valor devolvido. Chamá-lo aqui também gera um segundo
   * aviso, sem usuário, e todo login cai na tela de erro. */
  async validate(_accessToken: string, _refreshToken: string, profile: Profile): Promise<UserWithProfile> {
    const email = profile.emails?.[0]?.value;
    if (!email) throw new Error('O Google não retornou um e-mail para esta conta.');

    return this.authService.validateGoogleUser({
      googleId: profile.id,
      email,
      firstName: profile.name?.givenName || profile.displayName || 'Usuário',
      lastName: profile.name?.familyName || '',
      avatarUrl: profile.photos?.[0]?.value ?? null,
    });
  }
}
