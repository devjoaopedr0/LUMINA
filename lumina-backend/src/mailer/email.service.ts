import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isEmail } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { SharedLimitsService } from '../common/shared-limits.service';
import { PrismaService } from '../database/prisma.service';
import { EMAIL_CATALOG, EmailKind, EmailRefs, EmailSender, PreferenceKey } from './email-catalog';
import { EmailConfig, readEmailConfig } from './email-config';
import { EmailProvider, EmailProviderError, EmailRoute, createEmailProvider } from './email-provider';
import { EmailContent, appLink, renderEmail } from './email-template';
import { createUnsubscribeToken } from './unsubscribe-token';

export interface EnqueueInput {
  kind: EmailKind;
  userId: string;
  /** Identifica o acontecimento: com a mesma chave, só o primeiro pedido vale. */
  dedupeKey: string;
  refs?: EmailRefs;
}

interface DeliverInput {
  idempotencyKey: string;
  kind: string;
  category: string;
  sender: EmailSender;
  to: string;
  content: EmailContent;
  route?: EmailRoute;
  /** Para onde vão as respostas; sem isto, a caixa da equipe (EMAIL_REPLY_TO). */
  replyTo?: string;
  /** Só em não essenciais: gera os links de descadastro e preferências. */
  unsubscribe?: { userId: string; key: PreferenceKey };
}

/** Pode receber? Evita endereço inválido, reservado para testes ou bloqueado. */
export function isDeliverable(email: string, blockedDomains: string[]): boolean {
  if (email.length > 254 || !isEmail(email)) return false;
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  if (/(^|\.)(test|example|invalid|localhost)$/.test(domain) || /^example\.(com|net|org)$/.test(domain)) return false;
  return !blockedDomains.some((blocked) => domain === blocked || domain.endsWith(`.${blocked}`));
}

/**
 * Ponto único de envio. Os módulos pedem um e-mail pelo tipo (`enqueue`) e não
 * conhecem o provedor nem o texto. Pedir um e-mail nunca derruba a ação que o
 * gerou: falhas só vão para o log.
 */
@Injectable()
export class EmailService implements OnModuleInit {
  private readonly logger = new Logger(EmailService.name);
  readonly config: EmailConfig;
  private readonly provider: EmailProvider | null;
  /** Espera entre tentativas do envio direto (menor nos testes). */
  protected directRetryMs = 1500;
  /** Na Vercel, o JobsService usa isto para processar a fila logo depois. */
  onQueued: (() => void) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Optional() private readonly limits?: SharedLimitsService,
  ) {
    this.config = readEmailConfig((key) => this.configService.get(key));
    this.provider = this.createProvider();
  }

  protected createProvider(): EmailProvider | null {
    return createEmailProvider(
      this.config,
      process.env,
      async (key, max, windowMs) => (await this.limits?.take(key, max, windowMs)) ?? null,
      (message) => this.logger.warn(message),
    );
  }

  onModuleInit() {
    if (this.config.problem) this.logger.error(`E-mails desligados: ${this.config.problem}`);
    else this.logger.log(`E-mails: modo ${this.config.mode}, provedor ${this.provider?.name ?? 'nenhum'}.`);
  }

  /** Desligado, nada entra na fila: ligar depois não dispara e-mails antigos. */
  get queueEnabled(): boolean {
    return this.config.mode === 'full';
  }

  featureEnabled(key: PreferenceKey): boolean {
    return this.config.features[key] ?? true;
  }

  async enqueue(input: EnqueueInput): Promise<boolean> {
    return (await this.enqueueMany([input])) > 0;
  }

  /** Devolve quantos entraram na fila (os repetidos ficam de fora). */
  async enqueueMany(inputs: EnqueueInput[]): Promise<number> {
    if (!this.queueEnabled || !inputs.length) return 0;
    try {
      const { count } = await this.prisma.emailMessage.createMany({
        data: inputs.map(({ kind, userId, dedupeKey, refs }) => ({
          kind,
          userId,
          dedupeKey: dedupeKey.slice(0, 200),
          category: EMAIL_CATALOG[kind].category,
          refs: refs ?? {},
        })),
        skipDuplicates: true,
      });
      if (count) this.onQueued?.();
      return count;
    } catch (error) {
      this.logger.error(`Fila de e-mails indisponível (${inputs[0].kind}): ${(error as { code?: string }).code ?? (error as Error).name}`);
      return 0;
    }
  }

  /**
   * Envio imediato, fora da fila, para mensagens com segredo (código e link de
   * senha): assim ele nunca é gravado. Se falhar de vez, a pessoa pede outro.
   */
  async sendDirect(kind: 'email_verification' | 'password_reset' | 'trial_access' | 'feedback', to: string, content: EmailContent, replyTo?: string): Promise<void> {
    const idempotencyKey = randomUUID();
    // Vale para todas as tentativas: depois de uma falha sem resposta, não troca de serviço.
    const route: EmailRoute = { provider: null, save: async (provider) => { route.provider = provider; } };
    for (let attempt = 0; ; attempt += 1) {
      try {
        await this.deliver({ idempotencyKey, kind, category: 'ESSENTIAL', sender: 'notifications', to, content, route, replyTo });
        return;
      } catch (error) {
        const retryable = error instanceof EmailProviderError && (error.failure === 'transient' || error.failure === 'ambiguous');
        if (!retryable || attempt >= this.config.maxRetries) throw error;
        await sleep(this.directRetryMs * 2 ** attempt);
      }
    }
  }

  async deliver(input: DeliverInput): Promise<{ messageId: string | null }> {
    if (!this.provider) throw new EmailProviderError('configuration', 'disabled');
    // Arquivo local e testes aceitam contas de demonstração; envio real, não.
    const real = this.provider.name !== 'preview' && this.provider.name !== 'null';
    if (real && !isDeliverable(input.to, this.config.blockedDomains)) throw new EmailProviderError('permanent', 'invalid_recipient');
    const { subject, html, text } = renderEmail(input.content, {
      supportEmail: this.config.replyTo,
      ...(input.unsubscribe
        ? {
            unsubscribeUrl: this.link('/descadastrar', { token: this.unsubscribeToken(input.unsubscribe.userId, input.unsubscribe.key) }),
            preferencesUrl: this.link('/app/perfil'),
          }
        : {}),
    });
    return this.provider.send({
      idempotencyKey: input.idempotencyKey,
      kind: input.kind,
      category: input.category,
      from: { name: this.config.fromName, email: this.config.from[input.sender] },
      replyTo: input.replyTo ?? this.config.replyTo,
      to: input.to,
      subject,
      html,
      text,
      route: input.route,
    });
  }

  link(path: string, params?: Record<string, string>): string {
    return appLink(this.config.appUrl, path, params);
  }

  private unsubscribeToken(userId: string, key: PreferenceKey): string {
    return createUnsubscribeToken(this.configService.get<string>('JWT_SECRET') as string, userId, key);
  }
}
