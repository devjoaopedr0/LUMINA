import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import type { NextFunction, Request, Response } from 'express';

/**
 * Em produção, a API só atende o Worker da Cloudflare (worker/index.mjs). Ele
 * envia uma chave e o IP de quem chamou. Sem `PROXY_SECRET` (desenvolvimento),
 * nada é exigido e o IP enviado é ignorado, porque qualquer um poderia forjá-lo.
 */
export const PROXY_KEY_HEADER = 'x-lumina-proxy-key';
export const CLIENT_IP_HEADER = 'x-lumina-client-ip';

const digest = (value: string) => createHash('sha256').update(value).digest();

export function isFromProxy(headers: IncomingHttpHeaders, secret: string | undefined): boolean {
  const key = headers[PROXY_KEY_HEADER];
  return Boolean(secret) && typeof key === 'string' && timingSafeEqual(digest(key), digest(secret as string));
}

/** Única rota chamada sem o Worker: o agendamento da Vercel. Ela exige o CRON_SECRET. */
const DIRECT_PATHS = new Set(['GET /jobs/run']);

/** Recusa quem não veio pelo Worker. Precisa ser o primeiro da fila. */
export function proxyGuard(secret: string | undefined) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (!secret || isFromProxy(request.headers, secret) || DIRECT_PATHS.has(`${request.method} ${request.path}`)) {
      next();
      return;
    }
    response.status(403).json({ statusCode: 403, message: 'Acesso não permitido.' });
  };
}

export function clientIp(request: Request, secret: string | undefined): string {
  const forwarded = isFromProxy(request.headers, secret) ? request.headers[CLIENT_IP_HEADER] : undefined;
  return (typeof forwarded === 'string' && forwarded) || request.ip || request.socket.remoteAddress || 'unknown';
}
