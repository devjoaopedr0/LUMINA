import type { Request, Response } from 'express';

/**
 * Refresh token em cookie HttpOnly: o JavaScript da página não o lê, então uma
 * falha de XSS não consegue roubar a sessão de 7 dias (só o access token, que
 * dura 15 min).
 *
 * O app novo avisa que guarda a sessão no cookie com o cabeçalho
 * `X-Lumina-Refresh: cookie`. Sem ele (versão antiga do app ainda aberta), a
 * resposta continua trazendo o refresh token no corpo. O cookie só é aceito
 * junto com esse cabeçalho: um site de fora não consegue enviá-lo sem passar
 * pelo CORS, o que barra CSRF mesmo além do SameSite=Strict.
 */
export const REFRESH_COOKIE = 'lumina_rt';
export const REFRESH_MODE_HEADER = 'x-lumina-refresh';

export interface RefreshCookieConfig {
  /** Caminho que o navegador vê: `/api/auth` atrás do Worker, `/auth` em desenvolvimento. */
  path: string;
  secure: boolean;
}

type ConfigReader = { get<T = string>(key: string): T | undefined };

export function refreshCookieConfig(config: ConfigReader): RefreshCookieConfig {
  const behindProxy = Boolean(config.get<string>('PROXY_SECRET'));
  const secureSetting = config.get<string>('AUTH_COOKIE_SECURE');
  return {
    path: config.get<string>('AUTH_COOKIE_PATH') || (behindProxy ? '/api/auth' : '/auth'),
    secure: secureSetting ? secureSetting === 'true' : behindProxy || config.get<string>('NODE_ENV') === 'production',
  };
}

export function wantsCookie(request: Pick<Request, 'headers'>): boolean {
  const value = request.headers[REFRESH_MODE_HEADER];
  return (Array.isArray(value) ? value[0] : value)?.toLowerCase() === 'cookie';
}

/** Lê o cookie do refresh. Só vale com o cabeçalho do app (proteção contra CSRF). */
export function readRefreshCookie(request: Pick<Request, 'headers'>): string | null {
  if (!wantsCookie(request)) return null;
  const header = request.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== REFRESH_COOKIE) continue;
    const value = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(value) || null;
    } catch {
      return null;
    }
  }
  return null;
}

/** Validade do cookie = validade do próprio token (campo `exp` do JWT). */
function tokenMaxAgeMs(token: string, now = Date.now()): number | undefined {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { exp?: number };
    return typeof payload.exp === 'number' ? Math.max(0, payload.exp * 1000 - now) : undefined;
  } catch {
    return undefined;
  }
}

export function setRefreshCookie(response: Pick<Response, 'cookie'>, token: string, config: RefreshCookieConfig): void {
  response.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: config.secure,
    sameSite: 'strict',
    path: config.path,
    maxAge: tokenMaxAgeMs(token),
  });
}

export function clearRefreshCookie(response: Pick<Response, 'clearCookie'>, config: RefreshCookieConfig): void {
  response.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: config.secure, sameSite: 'strict', path: config.path });
}

/**
 * Entrega a sessão: no modo cookie, grava o cookie e tira o refresh token do
 * corpo; no modo antigo, devolve como antes.
 */
export function deliverSession<T extends { refreshToken: string }>(
  request: Pick<Request, 'headers'>,
  response: Pick<Response, 'cookie'>,
  auth: T,
  config: RefreshCookieConfig,
): T | Omit<T, 'refreshToken'> {
  if (!wantsCookie(request)) return auth;
  setRefreshCookie(response, auth.refreshToken, config);
  const { refreshToken: _omitted, ...rest } = auth;
  return rest;
}
