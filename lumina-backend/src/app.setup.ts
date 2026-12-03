import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { json, raw, urlencoded } from 'express';
import { LARGE_BODY_ROUTES } from './common/large-bodies';
import { proxyGuard } from './common/proxy';
import { MAX_PART_BYTES, PART_PATH } from './uploads/upload-rules';

export function corsOrigins(app: INestApplication): string[] | undefined {
  return app.get(ConfigService).get<string>('CORS_ORIGIN')?.split(',').map((origin) => origin.trim());
}

export function proxySecretOf(app: INestApplication): string | undefined {
  return app.get(ConfigService).get<string>('PROXY_SECRET') || undefined;
}

/**
 * Configuração comum ao servidor (main.ts) e à Vercel (vercel.ts). A aplicação
 * precisa ser criada com `bodyParser: false`: o padrão do Nest aceita só 100 kB.
 */
export function configureApp(app: INestApplication): void {
  // Antes de tudo: quem não veio pelo Worker da Cloudflare nem tem o corpo lido.
  app.use(proxyGuard(proxySecretOf(app)));
  for (const { pattern, maxMb } of LARGE_BODY_ROUTES) app.use(pattern, json({ limit: `${maxMb}mb` }));
  app.use(PART_PATH, raw({ type: 'application/octet-stream', limit: MAX_PART_BYTES }));
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: true, limit: '100kb' }));

  app.enableCors({
    origin: corsOrigins(app),
    credentials: true,
    // Sem isto o navegador repete a checagem (OPTIONS) a cada poucos segundos.
    maxAge: 7200,
  });

  // Validação automática de todo DTO de entrada. whitelist + forbidNonWhitelisted
  // rejeitam qualquer campo não declarado no DTO (evita mass assignment).
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
}
