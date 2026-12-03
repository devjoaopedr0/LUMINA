import { INestApplicationContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { IncomingMessage } from 'node:http';
import type { ServerOptions } from 'socket.io';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp, corsOrigins, proxySecretOf } from './app.setup';
import { isFromProxy } from './common/proxy';

/** Socket.IO (salas do Lumina Groups) com as mesmas origens do CORS HTTP. */
class CorsIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origins: string[] | undefined,
    private readonly proxySecret: string | undefined,
  ) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions) {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.origins ?? false, credentials: true },
      // O socket não passa pelos middlewares HTTP: a chave do Worker é conferida aqui.
      allowRequest: (request: IncomingMessage, decide: (error: string | null, ok: boolean) => void) =>
        decide(null, !this.proxySecret || isFromProxy(request.headers, this.proxySecret)),
    });
  }
}

/** Servidor sempre ligado (desenvolvimento, Docker). Na Vercel, quem inicia é vercel.ts. */
async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  // Ao parar o contêiner, fecha as conexões com o banco em vez de deixá-las presas.
  app.enableShutdownHooks();
  configureApp(app);
  const proxySecret = proxySecretOf(app);
  app.useWebSocketAdapter(new CorsIoAdapter(app, corsOrigins(app), proxySecret));

  // Atrás da Cloudflare, a documentação da API não fica pública.
  if (!proxySecret) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Lumina API — Auth')
      .setDescription('Cadastro, login e autenticação JWT da plataforma Lumina.')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swaggerConfig));
  }

  const port = app.get(ConfigService).get<number>('PORT') ?? 3001;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`Lumina backend rodando em http://localhost:${port}`);
  // eslint-disable-next-line no-console
  if (!proxySecret) console.log(`Swagger disponível em http://localhost:${port}/docs`);
}

bootstrap();
