import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';
import { isServerless } from '../common/serverless';

/**
 * Na Vercel podem existir várias instâncias: cada uma usa poucas conexões, e a
 * Vercel fecha as paradas antes de suspender a função. Use o "Transaction
 * pooler" da Supabase (porta 6543), que divide conexões entre instâncias.
 */
function serverlessAdapter(connectionString: string | undefined): PrismaPg {
  const pool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 5_000, connectionTimeoutMillis: 10_000 });
  // Sem isto, uma conexão parada que cai derrubaria a função inteira.
  pool.on('error', (error) => new Logger('PrismaService').warn(`Conexão parada caiu: ${error.name}`));
  attachDatabasePool(pool);
  if (connectionString?.includes('.pooler.supabase.com:5432')) {
    new Logger('PrismaService').warn('DATABASE_URL usa a porta 5432. Na Vercel, use a 6543 (Transaction pooler); a 5432 fica em DIRECT_URL, só para migrations.');
  }
  return new PrismaPg(pool, { disposeExternalPool: true });
}

function serverAdapter(connectionString: string | undefined): PrismaPg {
  return new PrismaPg({
    connectionString,
    // Abrir uma conexão com o banco remoto custa ~5 idas e voltas (TCP, TLS
    // e login). O padrão do pg fecha tudo após 10 s parado, e o clique
    // seguinte paga essa conta. Mantemos poucas sempre abertas: o pooler da
    // Supabase em modo sessão tem limite de clientes, dividido com scripts
    // e outras instâncias.
    min: 3,
    max: 10,
    idleTimeoutMillis: 60_000,
    keepAlive: true,
  });
}

/**
 * Wraps PrismaClient as a NestJS provider so it participates in the DI
 * container's lifecycle: connects when the module boots, disconnects
 * cleanly on shutdown. Every repository in the app depends on this single
 * instance instead of instantiating its own PrismaClient.
 *
 * A partir do Prisma 7, o client não conecta mais sozinho a partir de
 * DATABASE_URL — é obrigatório passar um "driver adapter" explícito. Aqui
 * usamos @prisma/adapter-pg (node-postgres), lendo a connection string via
 * ConfigService para manter a mesma fonte de configuração do resto da app.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(configService: ConfigService) {
    const connectionString = configService.get<string>('DATABASE_URL');
    super({ adapter: isServerless() ? serverlessAdapter(connectionString) : serverAdapter(connectionString) });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Conectado ao banco de dados via Prisma');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
