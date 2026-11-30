import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from '../auth.service';
import { JwtPayload } from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  /**
   * Validações em andamento. Uma tela dispara várias chamadas ao mesmo tempo
   * com o mesmo token; elas dividem a mesma consulta. Não é cache: a entrada
   * sai assim que a consulta termina, então revogar a sessão vale na próxima
   * requisição.
   */
  private readonly inFlight = new Map<string, ReturnType<AuthService['validateUserById']>>();

  constructor(
    configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') as string,
    });
  }

  /** Retorno vira `request.user` em qualquer rota protegida pelo JwtAuthGuard. */
  async validate(payload: JwtPayload) {
    const key = `${payload.sub}:${payload.sessionVersion ?? 0}:${payload.sessionId ?? ''}`;
    let pending = this.inFlight.get(key);
    if (!pending) {
      pending = this.authService
        .validateUserById(payload.sub, payload.sessionVersion, payload.sessionId)
        .finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, pending);
    }
    // Cópia por requisição: `request.user` de uma não pode afetar a outra.
    return { ...(await pending) };
  }
}
