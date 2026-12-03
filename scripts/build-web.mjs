// Junta o site e a plataforma em dist-web, para um só domínio:
//   /                 site (lumina-landing)
//   /login, /app/...  plataforma (lumina-app), na página app-shell.html
// A API fica em outro lugar e atende em /api (worker/index.mjs).
import { execSync } from 'node:child_process';
import { cpSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist-web');
// A API na Vercel roda como função: salas por consulta e arquivos grandes em partes.
// Com a API num servidor sempre ligado, defina VITE_API_SERVERLESS=false no build.
const env = { ...process.env, VITE_SINGLE_DOMAIN: 'true', VITE_API_SERVERLESS: process.env.VITE_API_SERVERLESS || 'true' };
// Um `.env` local ou uma variável esquecida trocaria o domínio único por outro endereço.
for (const name of ['VITE_API_URL', 'VITE_APP_URL', 'VITE_LANDING_URL']) env[name] = '';

function run(project, command) {
  console.log(`\n[${project}] ${command}`);
  execSync(command, { cwd: join(root, project), env, stdio: 'inherit' });
}

// Na Cloudflare, instala as dependências de cada projeto antes de compilar.
if (process.argv.includes('--install')) {
  run('lumina-landing', 'npm ci --include=dev');
  run('lumina-app', 'npm ci --include=dev');
}
run('lumina-landing', 'npm run build');
// Pasta própria de arquivos, para o site e a plataforma não se misturarem.
run('lumina-app', 'npx tsc -b && npx vite build --assetsDir plataforma');

rmSync(out, { recursive: true, force: true });
cpSync(join(root, 'lumina-landing', 'dist'), out, { recursive: true });
const appDist = join(root, 'lumina-app', 'dist');
// A página da plataforma ganha outro nome: `/` é o site.
cpSync(join(appDist, 'index.html'), join(out, 'app-shell.html'));
cpSync(appDist, out, {
  recursive: true,
  force: false, // Arquivos iguais nos dois (favicon) ficam com os do site.
  filter: (source) => source !== join(appDist, 'index.html'),
});

// Vale para os arquivos que saem direto. Nas páginas da plataforma, quem põe é o Worker.
writeFileSync(join(out, '_headers'), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin

/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/plataforma/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
`);

for (const file of ['index.html', 'app-shell.html', 'plataforma', 'assets', '_headers']) {
  if (!existsSync(join(out, file))) throw new Error(`Faltou ${file} em dist-web.`);
}
console.log('\nPronto: dist-web.');
