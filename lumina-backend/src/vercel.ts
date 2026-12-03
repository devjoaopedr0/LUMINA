import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import { NestFactory } from '@nestjs/core';
import type { JobsService } from './jobs/jobs.service';

interface Ready {
  listener: RequestListener;
  jobs: JobsService;
}

let ready: Promise<Ready> | null = null;

async function start(): Promise<Ready> {
  // Carregados só aqui: o AppModule valida as variáveis ao ser carregado, e um
  // erro fora deste ponto derrubaria a função sem uma resposta clara.
  const [{ AppModule }, { configureApp }, { JobsService: Jobs }] = await Promise.all([
    import('./app.module'),
    import('./app.setup'),
    import('./jobs/jobs.service'),
  ]);
  // Sem `listen`: quem recebe as conexões é a Vercel. O tempo real das salas
  // usa consultas periódicas (o app não abre socket), e o Swagger fica de fora.
  // `abortOnError: false`: o padrão do Nest encerraria o processo.
  const app = await NestFactory.create(AppModule, { bodyParser: false, abortOnError: false });
  configureApp(app);
  await app.init();
  return { listener: app.getHttpAdapter().getInstance() as RequestListener, jobs: app.get(Jobs) };
}

/** Pode ir para o log: as mensagens de conexão trazem o endereço do banco; a da validação só traz nomes de variáveis e regras. */
function startupProblem(error: unknown): string {
  const { message = '', name = 'Error', code } = error as Error & { code?: string };
  return message.startsWith('Configuração de ambiente inválida') ? message : code ?? name;
}

/** Tudo chega em `/api/...`, mas as rotas da API não têm esse prefixo. */
export function withoutApiPrefix(url: string | undefined): string {
  const path = (url ?? '/').replace(/^\/api(?=[/?]|$)/, '');
  return path.startsWith('/') ? path : `/${path}`;
}

/** Entrada da função na Vercel (chamada por `api/index.js`). */
export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  // A mesma instância atende várias requisições: a API inicia uma vez só. Se
  // falhar (banco fora do ar, por exemplo), a próxima requisição tenta de novo.
  ready ??= start().catch((error: unknown) => {
    ready = null;
    throw error;
  });

  let app: Ready;
  try {
    app = await ready;
  } catch (error) {
    console.error(`A API não iniciou: ${startupProblem(error)}`);
    response.statusCode = 503;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    response.end(JSON.stringify({ statusCode: 503, message: 'A Lumina está indisponível no momento. Tente de novo em instantes.' }));
    return;
  }

  request.url = withoutApiPrefix(request.url);
  app.jobs.onRequest();
  app.listener(request, response);
}
