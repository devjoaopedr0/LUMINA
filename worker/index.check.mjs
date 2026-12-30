// Regras do Worker, sem rede: npm run test:worker
import assert from 'node:assert/strict';
import worker from './index.mjs';
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS, headersFile } from './security-headers.mjs';

// O Node exige `duplex` ao repassar um corpo; o ambiente da Cloudflare, não.
const NodeRequest = globalThis.Request;
globalThis.Request = class extends NodeRequest {
  constructor(input, init) {
    super(input, init?.body ? { ...init, duplex: 'half' } : init);
  }
};

const KEY = 'chave-de-teste-com-mais-de-32-caracteres';
const sent = [];
const apiReply = (status = 200, headers = {}) => async (request) => {
  sent.push(request);
  return new Response(status === 302 ? null : '{"ok":true}', { status, headers });
};
const assets = [];
const ASSETS = {
  fetch: async (request) => {
    assets.push(new URL(request.url).pathname);
    return new Response('<html>plataforma</html>', { headers: { 'Content-Type': 'text/html' } });
  },
};
const call = (path, options = {}, env = {}) =>
  worker.fetch(new Request(`https://lumina.test${path}`, options), { ASSETS, PROXY_SECRET: KEY, API: { fetch: apiReply() }, ...env });

// Páginas da plataforma, com os cabeçalhos de segurança.
for (const path of ['/login', '/app/turmas', '/redefinir-senha?token=abc', '/oauth/callback', '/apinha']) {
  const page = await call(path);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.equal(page.headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(page.headers.get('Strict-Transport-Security'), 'max-age=31536000');
  // A política só avisa, sem bloquear.
  assert.equal(page.headers.get('Content-Security-Policy-Report-Only'), CONTENT_SECURITY_POLICY);
  assert.equal(page.headers.get('Content-Security-Policy'), null);
}
// O código do link de senha não é repassado.
assert.deepEqual([...new Set(assets)], ['/app-shell']);
assert.equal(sent.length, 0);

// A política libera o que a plataforma usa e nada de script inline ou eval.
const policy = Object.fromEntries(CONTENT_SECURITY_POLICY.split('; ').map((rule) => {
  const [name, ...sources] = rule.split(' ');
  return [name, sources];
}));
assert.deepEqual(policy['default-src'], ["'self'"]);
assert.deepEqual(policy['object-src'], ["'none'"]);
assert.ok(policy['script-src'].includes('https://www.youtube.com'));
assert.ok(!policy['script-src'].includes("'unsafe-inline'") && !policy['script-src'].includes("'unsafe-eval'"));
assert.ok(policy['frame-src'].includes('https://www.youtube-nocookie.com'));

// Os arquivos que saem direto levam os mesmos cabeçalhos (a Cloudflare aceita até 2.000 letras por linha).
const [everyFile] = headersFile().split('\n\n');
assert.equal(everyFile, ['/*', ...Object.entries(SECURITY_HEADERS).map(([name, value]) => `  ${name}: ${value}`)].join('\n'));
assert.ok(headersFile().split('\n').every((line) => line.length <= 2000));

// Arquivo antigo é 404; outros métodos não recebem a página.
assert.equal((await call('/plataforma/antigo.js')).status, 404);
assert.equal((await call('/assets/antigo.js')).status, 404);
assert.equal((await call('/login', { method: 'POST' })).status, 405);
assert.equal((await call('/assets/antigo.js')).headers.get('Strict-Transport-Security'), 'max-age=31536000');

// API: tira o prefixo e mantém método, corpo, busca e login.
await call('/api/search?q=a%20b&x=/api/y', {
  method: 'POST',
  body: '{"a":1}',
  headers: {
    Authorization: 'Bearer token',
    'CF-Connecting-IP': '203.0.113.7',
    // Tentativa de se passar pelo Worker e de forjar o IP.
    'X-Lumina-Client-IP': '1.2.3.4',
    'X-Lumina-Proxy-Key': 'falsa',
  },
  duplex: 'half',
});
const request = sent.at(-1);
assert.equal(request.url, 'http://api/search?q=a%20b&x=/api/y');
assert.equal(request.method, 'POST');
assert.equal(await request.text(), '{"a":1}');
assert.equal(request.headers.get('Authorization'), 'Bearer token');
assert.equal(request.headers.get('X-Lumina-Client-IP'), '203.0.113.7');
assert.equal(request.headers.get('X-Lumina-Proxy-Key'), KEY);
assert.equal(request.redirect, 'manual');

// O visitante não escolhe o destino: a chave só vai para a API.
for (const path of ['/api//outro.com/x', '/api/@outro.com', '/api/\\outro.com', '/api/../api//outro.com', '/api']) {
  await call(path);
  assert.equal(new URL(sent.at(-1).url).host, 'api', path);
}

// O redirecionamento do login com o Google volta para o navegador.
const redirect = await call('/api/auth/google', {}, { API: { fetch: apiReply(302, { Location: 'https://accounts.google.com/' }) } });
assert.equal(redirect.status, 302);
assert.equal(redirect.headers.get('Location'), 'https://accounts.google.com/');

// Sem configuração, a chave não sai e a resposta é clara.
const silent = console.error;
console.error = () => undefined;
const before = sent.length;
for (const env of [{ PROXY_SECRET: '' }, { API: undefined, API_ORIGIN: '' }]) {
  assert.equal((await call('/api/health', {}, env)).status, 503);
}
assert.equal(sent.length, before);

// API fora do ar: 503 em JSON, sem detalhes. Erros da própria API passam direto.
const down = await call('/api/health', {}, { API: { fetch: async () => { throw new Error('http://segredo-interno'); } } });
assert.equal(down.status, 503);
assert.ok(!(await down.text()).includes('segredo'));
assert.equal((await call('/api/health', {}, { API: { fetch: apiReply(530) } })).status, 503);
assert.equal((await call('/api/x', {}, { API: { fetch: apiReply(500) } })).status, 500);
assert.equal((await call('/api/x', {}, { API: { fetch: apiReply(429) } })).status, 429);
console.error = silent;

console.log('worker: ok');
