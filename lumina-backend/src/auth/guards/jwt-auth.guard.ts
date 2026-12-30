import { ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ALLOW_DURING_SIGNUP } from '../../common/decorators/allow-during-signup.decorator';

/** O cadastro está pela metade e a rota não faz parte dele? */
export function blockedBySignup(user: { signupStep?: string | null }, context: Pick<ExecutionContext, 'getHandler' | 'getClass'>): boolean {
  if (!user.signupStep) return false;
  const allowed = [context.getHandler(), context.getClass()].some((target) => Reflect.getMetadata(ALLOW_DURING_SIGNUP, target) === true);
  return !allowed;
}

/** Aplica a estratégia 'jwt' (ver JwtStrategy) a uma rota. Uso:
 * `@UseGuards(JwtAuthGuard)` no controller/handler. Quem não concluiu o
 * cadastro só passa nas rotas com `@AllowDuringSignup()`. */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = any>(err: any, user: any, info: any, context: ExecutionContext, status?: any): TUser {
    const authenticated = super.handleRequest<TUser>(err, user, info, context, status);
    if (blockedBySignup(authenticated as { signupStep?: string | null }, context)) {
      throw new ForbiddenException('Conclua seu cadastro para usar a Lumina.');
    }
    return authenticated;
  }
}
