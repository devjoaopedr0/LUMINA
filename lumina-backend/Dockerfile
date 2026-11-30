# API da Lumina para servidor sempre ligado (ARM ou x86). Guia: docs/DEPLOY_CLOUDFLARE.md
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json tsconfig.build.json ./
COPY src ./src
# `prisma generate` não acessa o banco.
RUN npx prisma generate && npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# Única pasta gravável: cópias das provas oficiais em PDF.
RUN mkdir .cache && chown node:node .cache
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3001/health',{headers:{'x-lumina-proxy-key':process.env.PROXY_SECRET||''}}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "dist/main.js"]
