import { Controller, ForbiddenException, Get, Module, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { AccountType } from '@prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../database/prisma.service';
import { isServerless } from '../common/serverless';
import { readEmailConfig } from '../mailer/email-config';
import { StorageModule } from '../storage/storage.module';
import { StorageService } from '../storage/storage.service';

export type ServiceState = 'ok' | 'off' | 'limited' | 'misconfigured' | 'down';

export interface ServiceHealth {
  state: ServiceState;
  /** Sem ele a plataforma não funciona; os outros só desligam uma parte. */
  essential: boolean;
  detail: string;
}

export interface HealthReport {
  /** ok: tudo certo; degraded: algum opcional fora; down: o banco caiu. */
  status: 'ok' | 'degraded' | 'down';
  checkedAt: string;
  services: { database: ServiceHealth & { latencyMs: number | null }; ai: ServiceHealth; email: ServiceHealth; storage: ServiceHealth };
}

export interface HealthInputs {
  database: { ok: boolean; latencyMs: number | null };
  aiProvider: string | undefined;
  email: { mode: 'full' | 'auth-only' | 'off'; provider: string; problem: string | null };
  storageDriver: 'supabase' | 'local' | 'none';
  production: boolean;
}

/**
 * Situação de cada serviço, só pela configuração (sem chamar a IA nem o
 * e-mail: o check não pode gastar cota). Só o banco é essencial.
 */
export function healthReport(input: HealthInputs, now = new Date()): HealthReport {
  const provider = input.aiProvider?.trim().toLowerCase() || 'mock';
  const ai: ServiceHealth =
    provider === 'mock'
      ? { state: 'off', essential: false, detail: 'Sem provedor de IA (AI_PROVIDER vazio ou mock): a LuminIA responde em modo de demonstração.' }
      : { state: 'ok', essential: false, detail: `Provedor: ${provider}.` };
  const email: ServiceHealth = input.email.problem
    ? { state: 'misconfigured', essential: false, detail: input.email.problem }
    : input.email.mode === 'full'
      ? { state: 'ok', essential: false, detail: `Envio ligado (${input.email.provider}).` }
      : input.email.mode === 'auth-only'
        ? { state: 'limited', essential: false, detail: 'Só e-mails de verificação e de senha; avisos e campanhas desligados.' }
        : { state: 'off', essential: false, detail: 'Envio de e-mails desligado.' };
  const storage: ServiceHealth =
    input.storageDriver === 'supabase'
      ? { state: 'ok', essential: false, detail: 'Supabase Storage.' }
      : input.storageDriver === 'local'
        ? { state: input.production ? 'misconfigured' : 'limited', essential: false, detail: 'Pasta local (só para desenvolvimento).' }
        : { state: 'off', essential: false, detail: 'Sem armazenamento: Captura, importação de provas e fotos não guardam imagens.' };
  const database = input.database.ok
    ? { state: 'ok' as const, essential: true, detail: 'Respondeu.', latencyMs: input.database.latencyMs }
    : { state: 'down' as const, essential: true, detail: 'Não respondeu.', latencyMs: null };
  const optional = [ai, email, storage];
  const status = database.state === 'down' ? 'down' : optional.every((s) => s.state === 'ok') ? 'ok' : 'degraded';
  return { status, checkedAt: now.toISOString(), services: { database, ai, email, storage } };
}

@ApiExcludeController()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Para conferir a publicação e para o Docker: a API iniciou e fala com o
   * banco. Público e mínimo de propósito; IA, e-mail e armazenamento fora do
   * ar não derrubam este check (veja /health/details).
   */
  @Get()
  async check() {
    if (!(await this.pingDatabase()).ok) throw new ServiceUnavailableException('Banco de dados indisponível.');
    return { status: 'ok' };
  }

  /** Cada serviço separado, essencial ou opcional. Só a administração vê. */
  @Get('details')
  @UseGuards(JwtAuthGuard)
  async details(@CurrentUser() user: { id: string }): Promise<HealthReport> {
    const account = await this.prisma.user.findUnique({ where: { id: user.id }, select: { accountType: true } });
    if (account?.accountType !== AccountType.ADMIN) throw new ForbiddenException('Só a administração da Lumina vê a saúde dos serviços.');
    const email = readEmailConfig((key) => this.config.get(key));
    return healthReport({
      database: await this.pingDatabase(),
      aiProvider: this.config.get<string>('AI_PROVIDER'),
      email: { mode: email.mode, provider: email.provider, problem: email.problem },
      storageDriver: this.storage.driver(),
      production: this.config.get<string>('NODE_ENV') === 'production' || isServerless(),
    });
  }

  private async pingDatabase(): Promise<{ ok: boolean; latencyMs: number | null }> {
    const started = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { ok: true, latencyMs: Date.now() - started };
    } catch {
      return { ok: false, latencyMs: null };
    }
  }
}

@Module({ imports: [StorageModule], controllers: [HealthController] })
export class HealthModule {}
