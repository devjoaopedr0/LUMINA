/**
 * Porta de entrada da Lumina na Cloudflare (docs/DEPLOY_CLOUDFLARE.md).
 * - Arquivos de dist-web saem direto, sem passar por aqui (grátis e sem limite).
 * - /api/... vai para a API, que fica na Oracle atrás de um túnel.
 * - Qualquer outra página é a plataforma (app-shell.html).
 *
 * Configuração: PROXY_SECRET (segredo, igual ao da API) e a ligação com a API,
 * por Workers VPC (`API`) ou por um endereço do túnel (`API_ORIGIN`).
 */
const PAGE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return proxyToApi(request, url, env);
    // Arquivo de uma versão antiga: 404 de verdade, e não a página no lugar do script.
    if (/^\/(assets|plataforma)\//.test(url.pathname)) return new Response('Não encontrado.', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Método não permitido.', { status: 405 });
    return appPage(request, url, env);
  },
};

async function appPage(request, url, env) {
  // Sem `.html`: com a extensão, a Cloudflare responderia com um redirecionamento.
  const page = await env.ASSETS.fetch(new Request(new URL('/app-shell', url), { method: request.method }));
  const response = new Response(page.body, page);
  for (const [name, value] of Object.entries(PAGE_HEADERS)) response.headers.set(name, value);
  return response;
}

async function proxyToApi(request, url, env) {
  const origin = env.API ? 'http://api' : env.API_ORIGIN;
  if (!origin || !env.PROXY_SECRET) {
    console.error('Faltam PROXY_SECRET e a ligação com a API (API ou API_ORIGIN).');
    return unavailable();
  }

  // As rotas da API não têm o prefixo /api. O endereço vem sempre da configuração.
  const target = new URL(origin);
  target.pathname = url.pathname.slice('/api'.length) || '/';
  target.search = url.search;

  const headers = new Headers(request.headers);
  // `set` substitui qualquer valor que o visitante tenha tentado enviar.
  headers.set('X-Lumina-Proxy-Key', env.PROXY_SECRET);
  headers.set('X-Lumina-Client-IP', request.headers.get('CF-Connecting-IP') ?? '');

  const forwarded = new Request(target, {
    method: request.method,
    headers,
    body: request.body,
    // Quem segue o redirecionamento (login com o Google) é o navegador.
    redirect: 'manual',
    // Respostas com dados de alunos nunca ficam em cache.
    ...(env.API ? {} : { cache: 'no-store' }),
  });

  try {
    const response = env.API ? await env.API.fetch(forwarded) : await fetch(forwarded);
    // 52x e 530: a Cloudflare não alcançou a API e devolveu uma página própria.
    return response.status >= 520 && response.status <= 530 ? unavailable() : response;
  } catch (error) {
    console.error(`A API não respondeu: ${error instanceof Error ? error.name : 'erro'}`);
    return unavailable();
  }
}

function unavailable() {
  return Response.json(
    { statusCode: 503, message: 'A Lumina está indisponível no momento. Tente de novo em instantes.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
