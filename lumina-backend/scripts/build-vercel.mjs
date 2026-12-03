// Monta a API para a Vercel (pasta raiz do projeto: lumina-backend).
// O site e a plataforma ficam no Worker da Cloudflare, que repassa /api/* para cá.
// Não aplica migrations: isso é feito à parte (docs/DEPLOY_CLOUDFLARE.md).
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const backend = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (command) => {
  console.log(`\n> ${command}`);
  execSync(command, { cwd: backend, stdio: 'inherit' });
};

run('npx prisma generate');
run('npm run build');

// Junta a API (já compilada pelo tsc, que grava os tipos usados pelo Nest) em
// um arquivo. Abrir milhares de arquivos deixaria lenta a primeira requisição.
await build({
  absWorkingDir: backend,
  entryPoints: ['dist/vercel.js'],
  outfile: 'dist/vercel.bundle.cjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  keepNames: true,
  logLevel: 'warning',
  external: [
    // Têm arquivos próprios (binários, WASM): a Vercel copia a pasta (vercel.json).
    'bcrypt', '@prisma/client', 'pdfjs-dist',
    // Opcionais que a Lumina não usa.
    'pg-native', '@nestjs/microservices', '@nestjs/microservices/*', '@nestjs/platform-fastify', '@fastify/*',
    '@nestjs/websockets/socket-module', 'class-transformer/storage', 'bufferutil', 'utf-8-validate',
  ],
});
console.log('\nPronto: dist/vercel.bundle.cjs');
