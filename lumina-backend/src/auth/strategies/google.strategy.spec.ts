import { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Profile } from 'passport-google-oauth20';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthService } from '../auth.service';
import { GoogleAuthGuard } from '../guards/google-auth.guard';
import { GoogleStrategy } from './google.strategy';

const USER = { id: 'aluno-1' };
const config = new ConfigService({
  GOOGLE_CLIENT_ID: 'id-de-teste',
  GOOGLE_CLIENT_SECRET: 'segredo-de-teste',
  GOOGLE_CALLBACK_URL: 'https://app.exemplo.com/api/auth/google/callback',
  FRONTEND_URL: 'https://app.exemplo.com',
});
const profile = (over: Partial<Profile> = {}) =>
  ({ id: 'g-1', displayName: 'Ana Lima', name: { givenName: 'Ana', familyName: 'Lima' }, emails: [{ value: 'ana@exemplo.com', verified: true }], photos: [], ...over }) as unknown as Profile;

/** Passa pelo guard e pela biblioteca reais; só as duas chamadas ao Google são simuladas. */
describe('volta do login com Google', () => {
  const validateGoogleUser = vi.fn();
  let googleProfile: Profile;

  async function callback() {
    const strategy = new GoogleStrategy(config, { validateGoogleUser } as unknown as AuthService);
    const oauth2 = (strategy as unknown as { _oauth2: { getOAuthAccessToken: unknown } })._oauth2;
    oauth2.getOAuthAccessToken = (_code: string, _params: unknown, done: (...args: unknown[]) => void) => done(null, 'acesso', undefined, {});
    strategy.userProfile = (_token, done) => done(null, googleProfile);

    const request: Record<string, unknown> = { query: { code: 'codigo' }, headers: {} };
    const response = { headersSent: false, redirect: vi.fn(() => { response.headersSent = true; }) };
    const http = { getRequest: () => request, getResponse: () => response };
    await new GoogleAuthGuard(config).canActivate({ switchToHttp: () => http } as unknown as ExecutionContext);
    // Dá tempo de um segundo aviso da biblioteca aparecer.
    await new Promise((resolve) => setTimeout(resolve, 10));
    return { user: request.user, redirect: response.redirect };
  }

  beforeEach(() => {
    validateGoogleUser.mockReset().mockResolvedValue(USER);
    googleProfile = profile();
  });

  it('entrega o usuário sem mandar para a tela de erro', async () => {
    const { user, redirect } = await callback();
    expect(user).toBe(USER);
    expect(redirect).not.toHaveBeenCalled();
    expect(validateGoogleUser).toHaveBeenCalledWith({ googleId: 'g-1', email: 'ana@exemplo.com', firstName: 'Ana', lastName: 'Lima', avatarUrl: null });
  });

  it('sem e-mail no perfil, volta para o login com o motivo', async () => {
    googleProfile = profile({ emails: [] });
    const { redirect } = await callback();
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(new URL((redirect.mock.calls as unknown[][])[0][0] as string).searchParams.get('oauthError')).toBe('O Google não retornou um e-mail para esta conta.');
    expect(validateGoogleUser).not.toHaveBeenCalled();
  });
});
