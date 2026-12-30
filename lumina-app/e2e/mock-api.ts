/**
 * API simulada para os testes de ponta a ponta. Toda chamada ao endereço falso
 * da API (playwright.config.ts) é atendida aqui, dentro do navegador do teste:
 * nada sai para a rede e nada chega ao banco.
 *
 * Cada teste registra as respostas de que precisa com `api.on(...)`. Uma
 * chamada sem resposta registrada devolve 404 e fica em `api.unhandled`, para
 * o teste mostrar o que faltou simular.
 */
import { test as base, expect, type Page, type Route } from '@playwright/test';

export const API = 'http://api.e2e.test';

type Json = unknown;
type Handler = (ctx: { url: URL; body: any; route: Route }) => Json | { status: number; body: Json } | Promise<Json>;

export interface MockApi {
  on(method: string, path: string | RegExp, handler: Handler | Json): MockApi;
  /** `url` traz a query (?a=1&b=2) para conferir filtros. */
  calls: { method: string; path: string; url: string; body: any }[];
  unhandled: string[];
  /** Entra direto, sem passar pela tela de login. */
  signIn(user?: Partial<ApiUserLike>): Promise<void>;
}

export interface ApiUserLike {
  id: string;
  email: string;
  accountType: string;
  firstName: string;
  termsCurrent: boolean;
  [key: string]: unknown;
}

export function makeUser(over: Partial<ApiUserLike> = {}): ApiUserLike {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'aluna@e2e.test',
    emailVerified: true,
    status: 'ACTIVE',
    lastLogin: null,
    createdAt: '2026-12-01T12:00:00.000Z',
    hasPassword: true,
    accountType: 'STUDENT_INDEPENDENT',
    firstName: 'Marina',
    lastName: 'Teste',
    username: null,
    avatarUrl: null,
    phone: null,
    birthDate: null,
    bio: null,
    educationLevel: null,
    schoolYear: null,
    schoolName: null,
    desiredCourse: null,
    targetUniversity: null,
    sisuModality: null,
    preferredStudyPeriod: null,
    studySessionMinutes: null,
    weeklyStudyDays: null,
    // Trilha já escolhida: o cartão "Escolha sua trilha" só aparece no teste dele.
    studyTracks: ['ENEM'],
    studyTrackOther: null,
    teacherSubject: null,
    termsVersion: '2026-12',
    termsAcceptedAt: '2026-12-01T12:00:00.000Z',
    termsCurrent: true,
    ...over,
  };
}

/** O app manda cookies (credentials: include): o CORS precisa devolver a origem exata. */
const cors = (route: Route) => ({
  'access-control-allow-origin': route.request().headers()['origin'] ?? 'http://localhost:5190',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
});

const json = (route: Route, status: number, body: Json) =>
  route.fulfill({ status, contentType: 'application/json', headers: cors(route), body: body === undefined ? '' : JSON.stringify(body) });

export async function installMockApi(page: Page): Promise<MockApi> {
  const handlers: { method: string; path: string | RegExp; handler: Handler | Json }[] = [];
  const api: MockApi = {
    calls: [],
    unhandled: [],
    on(method, path, handler) {
      // A última registrada vence: o teste pode trocar uma resposta padrão.
      handlers.unshift({ method: method.toUpperCase(), path, handler });
      return api;
    },
    async signIn(over = {}) {
      const user = makeUser(over);
      api.on('GET', '/auth/me', user);
      await page.addInitScript(() => localStorage.setItem('lumina_access_token', 'token-e2e'));
    },
  };

  await page.route(`${API}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    if (method === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: cors(route) });
    }
    let body: any = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    api.calls.push({ method, path: url.pathname, url: url.pathname + url.search, body });
    const found = handlers.find((h) => h.method === method && (typeof h.path === 'string' ? h.path === url.pathname : h.path.test(url.pathname)));
    if (!found) {
      api.unhandled.push(`${method} ${url.pathname}`);
      return json(route, 404, { statusCode: 404, message: `Sem resposta simulada para ${method} ${url.pathname}` });
    }
    const result = typeof found.handler === 'function' ? await (found.handler as Handler)({ url, body, route }) : found.handler;
    if (result && typeof result === 'object' && 'status' in (result as object) && 'body' in (result as object)) {
      const { status, body: payload } = result as { status: number; body: Json };
      return json(route, status, payload);
    }
    return json(route, 200, result);
  });

  // Padrões: sem sessão de refresh e sem notificações.
  api.on('POST', '/auth/refresh', { status: 401, body: { message: 'Sessão encerrada.' } });
  api.on('GET', '/users/me/preferences', {});
  // Provas com questões publicadas (trilhas e filtro de exame).
  api.on('GET', '/public/exam-coverage', [{ exam: 'ENEM', questions: 93, years: [2024] }, { exam: 'FUVEST', questions: 78, years: [2027] }]);
  return api;
}

/** `test` com a API simulada e uma verificação de que a tela não quebrou. */
export const test = base.extend<{ api: MockApi }>({
  api: async ({ page }, provide, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const api = await installMockApi(page);
    await provide(api);
    if (api.unhandled.length && process.env.E2E_DEBUG) console.log(`[sem mock] ${testInfo.title}: ${[...new Set(api.unhandled)].join(', ')}`);
    if (api.unhandled.length) testInfo.annotations.push({ type: 'sem mock', description: [...new Set(api.unhandled)].join(', ') });
    expect(errors, 'erros de JavaScript na página').toEqual([]);
  },
});

export { expect };
