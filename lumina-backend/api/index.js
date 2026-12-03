// Função única da API na Vercel: atende tudo em /api/... (ver docs/DEPLOY_VERCEL.md).
// Compilado antes por scripts/build-vercel.mjs; o Worker da Cloudflare encaminha /api para cá.
process.env.LUMINA_SERVERLESS = '1';
// A validação do ambiente exige PORT, mas aqui nenhuma porta é aberta.
process.env.PORT ||= '3001';

module.exports = require('../dist/vercel.bundle.cjs').default;
