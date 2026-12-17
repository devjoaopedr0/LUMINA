import { forgetChats } from '@/lib/luminia-memory';
export const ACCESS_TOKEN_KEY = "lumina_access_token";
/**
 * Onde versões antigas guardavam o refresh token. Hoje a sessão longa fica num
 * cookie HttpOnly que o JavaScript não lê (uma falha de XSS não rouba a sessão).
 * A chave só é usada para migrar quem já estava logado e quando o servidor
 * ainda é de uma versão anterior (devolve o refresh no corpo).
 */
export const REFRESH_TOKEN_KEY = "lumina_refresh_token";

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

/** Refresh token antigo, guardado antes do cookie; null depois da migração. */
export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

/** Sem `refreshToken`, a sessão longa está no cookie: apaga a cópia antiga. */
export function setTokens(accessToken: string, refreshToken?: string | null): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  else localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function clearTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  // A conversa com a LuminIA guardada na aba não fica para a próxima pessoa.
  forgetChats();
}
