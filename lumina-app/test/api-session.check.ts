import assert from 'node:assert/strict';
import { ApiError, createApiClient, isSessionRejected } from '../src/lib/api-client-core.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

async function checks() {
  let refreshToken: string | null = 'refresh-old';
  let clearCount = 0;
  let refreshCalls = 0;
  const stored: string[][] = [];

  const concurrentClient = createApiClient({
    baseUrl: 'http://api.test',
    getRefreshToken: () => refreshToken,
    setTokens: (access, refresh) => {
      stored.push([access, refresh]);
      refreshToken = refresh;
    },
    clearTokens: () => { clearCount++; },
    fetch: async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCalls++;
        await Promise.resolve();
        return jsonResponse({ accessToken: 'access-new', refreshToken: 'refresh-new' });
      }
      const authorization = new Headers(init?.headers).get('Authorization');
      return authorization === 'Bearer access-new' ? jsonResponse([{ id: 1 }]) : jsonResponse({}, 401);
    },
  });

  const calls = Array.from({ length: 6 }, () => concurrentClient.request<unknown[]>('/subjects', {
    headers: { Authorization: 'Bearer access-old' },
  }));
  const results = await Promise.all(calls);
  assert.equal(refreshCalls, 1, 'requisições concorrentes devem compartilhar um único refresh');
  assert.deepEqual(results, Array.from({ length: 6 }, () => [{ id: 1 }]));
  assert.deepEqual(stored, [['access-new', 'refresh-new']]);
  assert.equal(clearCount, 0);

  let expirationEvents = 0;
  const expiredClient = createApiClient({
    baseUrl: 'http://api.test',
    getRefreshToken: () => 'expired',
    setTokens: () => assert.fail('tokens expirados não podem ser salvos'),
    clearTokens: () => { clearCount++; },
    fetch: async () => jsonResponse({ message: 'não autorizado' }, 401),
  });
  expiredClient.onSessionExpired(() => { expirationEvents++; });
  await assert.rejects(
    expiredClient.request('/study/progress', { headers: { Authorization: 'Bearer expired' } }),
    (error: unknown) => error instanceof ApiError && error.status === 401,
  );
  assert.equal(expirationEvents, 1);
  assert.equal(clearCount, 1);

  // Renovação com o servidor fora do ar (5xx) ou sem rede: o aluno continua logado.
  for (const failure of ['server', 'network'] as const) {
    let cleared = 0;
    let expired = 0;
    const flakyClient = createApiClient({
      baseUrl: 'http://api.test',
      getRefreshToken: () => 'refresh-ok',
      setTokens: () => assert.fail('nada a salvar quando a renovação falha'),
      clearTokens: () => { cleared++; },
      fetch: async (input) => {
        if (String(input).endsWith('/auth/refresh')) {
          if (failure === 'network') throw new TypeError('Failed to fetch');
          return jsonResponse({ message: 'erro' }, 503);
        }
        return jsonResponse({}, 401);
      },
    });
    flakyClient.onSessionExpired(() => { expired++; });
    await assert.rejects(
      flakyClient.request('/auth/me', { headers: { Authorization: 'Bearer old' } }),
      (error: unknown) => error instanceof ApiError && error.status === 503,
    );
    assert.equal(cleared, 0, `falha temporária (${failure}) não pode apagar a sessão`);
    assert.equal(expired, 0);
  }
  assert.equal(isSessionRejected(new ApiError(401, 'x')), true);
  assert.equal(isSessionRejected(new ApiError(403, 'x')), true);
  assert.equal(isSessionRejected(new ApiError(503, 'x')), false);
  assert.equal(isSessionRejected(new TypeError('Failed to fetch')), false);

  const offlineClient = createApiClient({
    baseUrl: 'http://api.test',
    getRefreshToken: () => null,
    setTokens: () => undefined,
    clearTokens: () => undefined,
    fetch: async () => { throw new TypeError('Failed to fetch'); },
  });
  await assert.rejects(offlineClient.request('/subjects'), /Failed to fetch/);

  const emptyClient = createApiClient({
    baseUrl: 'http://api.test',
    getRefreshToken: () => null,
    setTokens: () => undefined,
    clearTokens: () => undefined,
    fetch: async () => new Response(null, { status: 200 }),
  });
  assert.equal(await emptyClient.request('/study/schedule'), null);

  // Sessão no cookie HttpOnly: o app não guarda nem envia o refresh token; o
  // navegador manda o cookie (credentials) e o cabeçalho prova que é o app.
  const seen: { url: string; init?: RequestInit }[] = [];
  const saved: [string, string | null | undefined][] = [];
  let legacy: string | null = null;
  const cookieClient = createApiClient({
    baseUrl: 'http://api.test',
    getRefreshToken: () => legacy,
    setTokens: (access, refresh) => { saved.push([access, refresh]); },
    clearTokens: () => undefined,
    fetch: async (input, init) => {
      const url = String(input);
      seen.push({ url, init });
      if (url.endsWith('/auth/refresh')) return jsonResponse({ accessToken: 'access-cookie' });
      const authorization = new Headers(init?.headers).get('Authorization');
      return authorization === 'Bearer access-cookie' ? jsonResponse({ ok: true }) : jsonResponse({}, 401);
    },
  });
  assert.deepEqual(await cookieClient.request('/auth/me', { headers: { Authorization: 'Bearer velho' } }), { ok: true });
  const refreshCall = seen.find((c) => c.url.endsWith('/auth/refresh'));
  assert.ok(refreshCall, 'sem token guardado, a renovação ainda tenta pelo cookie');
  assert.equal(refreshCall.init?.credentials, 'include');
  assert.equal(new Headers(refreshCall.init?.headers).get('X-Lumina-Refresh'), 'cookie');
  assert.equal(refreshCall.init?.body, '{}', 'o refresh token não sai do app');
  assert.deepEqual(saved, [['access-cookie', undefined]], 'sem refresh no corpo, nada de refresh token no aparelho');
  for (const call of seen) {
    assert.equal(call.init?.credentials, 'include', `${call.url} precisa enviar o cookie`);
    assert.equal(new Headers(call.init?.headers).get('X-Lumina-Refresh'), 'cookie');
  }

  // Migração: o token antigo vai uma última vez no corpo.
  seen.length = 0;
  legacy = 'refresh-antigo';
  await cookieClient.refreshSession();
  assert.equal(seen[0].init?.body, JSON.stringify({ refreshToken: 'refresh-antigo' }));

}

await checks();
console.log('API session checks passed: concurrency, expiration, temporary refresh failure, offline failure, empty response, cookie session, legacy migration.');
