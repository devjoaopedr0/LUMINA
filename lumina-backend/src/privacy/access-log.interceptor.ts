import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { tap } from 'rxjs';
import { clientIp } from '../common/proxy';
import { AccessEvent, AccessLogService } from './access-log.service';

/** Entradas na conta: o id vem da resposta (login, cadastro, renovação) ou do Google. */
const ENTRY_EVENTS: Record<string, AccessEvent> = {
  'POST /auth/login': 'login',
  'POST /auth/register': 'signup',
  'POST /auth/refresh': 'refresh',
  'GET /auth/google/callback': 'google',
};

/** Qual evento registrar e de quem, ou null. Separado para testar. */
export function accessEventFor(
  method: string,
  path: string,
  requestUserId: string | undefined,
  body: unknown,
): { userId: string; event: AccessEvent } | null {
  const entry = ENTRY_EVENTS[`${method} ${path.replace(/\/+$/, '')}`];
  if (entry) {
    const fromBody = (body as { user?: { id?: unknown } } | null | undefined)?.user?.id;
    const userId = typeof fromBody === 'string' ? fromBody : requestUserId;
    return userId ? { userId, event: entry } : null;
  }
  return requestUserId ? { userId: requestUserId, event: 'activity' } : null;
}

/** Registra os acessos que deram certo. Erros e requisições sem conta não entram. */
@Injectable()
export class AccessLogInterceptor implements NestInterceptor {
  private readonly proxySecret: string | undefined;

  constructor(
    private readonly logs: AccessLogService,
    config: ConfigService,
  ) {
    this.proxySecret = config.get<string>('PROXY_SECRET') || undefined;
  }

  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType() !== 'http') return next.handle();
    const request = context.switchToHttp().getRequest<Request & { user?: { id?: string } }>();
    return next.handle().pipe(
      tap((body) => {
        const found = accessEventFor(request.method, request.path, request.user?.id, body);
        if (found) void this.logs.record(found.userId, clientIp(request, this.proxySecret), found.event);
      }),
    );
  }
}
