import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AccountType, BillingCycle, PlanTier, Prisma, Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { EmailService } from '../mailer/email.service';
import { EntitlementsService } from './entitlements.service';
import { addMonths } from './founder-policy';

/** Marca, em `billingType`, a cobrança feita por um link fixo do Mercado Pago. */
export const LINK_BILLING_TYPE = 'LINK';
const WITHDRAWAL_DAYS = 7;
const LINK_HOSTS = /^(?:[a-z0-9-]+\.)*(?:mercadopago\.com\.br|mercadopago\.com|mpago\.la|mpago\.li)$/;

/** Link criado no painel do Mercado Pago; qualquer outro endereço é ignorado. */
export function paymentLinkFromEnv(cycle: BillingCycle, env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (cycle === BillingCycle.YEARLY ? env.MERCADO_PAGO_YEARLY_LINK : env.MERCADO_PAGO_MONTHLY_LINK)?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.port && LINK_HOSTS.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

/** Andamento da conferência, guardado em `note` (JSON). Só existe na cobrança por link. */
export interface LinkProgress {
  claimedAt?: string;
  payerName?: string;
  operation?: string;
  confirmedAt?: string;
  rejectedAt?: string;
  refundRequestedAt?: string;
  refundedAt?: string;
}

export const isLinkCharge = (sub: Pick<Subscription, 'source' | 'billingType'>) => sub.source === SubscriptionSource.MERCADO_PAGO && sub.billingType === LINK_BILLING_TYPE;

export function linkProgress(sub: Pick<Subscription, 'note'>): LinkProgress {
  try {
    const parsed: unknown = JSON.parse(sub.note || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as LinkProgress) : {};
  } catch {
    return {};
  }
}

/** O aluno disse que pagou e ninguém conferiu ainda. */
export const isAwaitingReview = (sub: Pick<Subscription, 'note'>) => {
  const progress = linkProgress(sub);
  return !!progress.claimedAt && !progress.confirmedAt && !progress.rejectedAt;
};

/**
 * Premium pago por um link fixo do Mercado Pago, igual para todos os alunos.
 *
 * O link não diz quem pagou. Por isso o aluno informa o pagamento e a
 * administração confere no painel do Mercado Pago antes de liberar. O número da
 * operação é único no banco: um pagamento não libera duas contas.
 */
@Injectable()
export class PaymentLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    @Optional() private readonly emails?: EmailService,
  ) {}

  async start(userId: string, cycle: BillingCycle, priceCents: number, link: string): Promise<Subscription> {
    return this.prisma.subscription.create({
      data: {
        userId, tier: PlanTier.PREMIUM, status: SubscriptionStatus.PENDING, source: SubscriptionSource.MERCADO_PAGO,
        billingType: LINK_BILLING_TYPE, billingCycle: cycle, priceCents, invoiceUrl: link,
      },
    });
  }

  /** O aluno avisa que pagou. Não libera nada: só entra na fila de conferência. */
  async claim(userId: string, payerName: string, operation: string | undefined, now: Date = new Date()): Promise<Subscription> {
    const sub = await this.prisma.subscription.findFirst({
      where: { userId, source: SubscriptionSource.MERCADO_PAGO, billingType: LINK_BILLING_TYPE, status: SubscriptionStatus.PENDING },
      orderBy: { createdAt: 'desc' },
    });
    if (!sub) throw new NotFoundException('Não há pagamento em aberto. Escolha o plano primeiro.');
    if (isAwaitingReview(sub)) throw new ConflictException('Seu pagamento já está em conferência.');
    const name = payerName.trim();
    if (name.length < 3) throw new BadRequestException('Informe o nome de quem pagou.');
    const updated = await this.write(sub, { claimedAt: now.toISOString(), payerName: name, ...(operation ? { operation } : {}) });
    await this.emails?.enqueue({ kind: 'subscription_started', userId, dedupeKey: `started:${sub.id}`, refs: { subscriptionId: sub.id } });
    return updated;
  }

  /** Pago: o estorno é feito por uma pessoa, no painel. Aqui só entra o pedido. */
  async requestRefund(sub: Subscription, now: Date): Promise<Subscription> {
    const progress = linkProgress(sub);
    if (progress.refundRequestedAt) throw new ConflictException('Seu pedido de reembolso já foi recebido.');
    const confirmed = new Date(progress.confirmedAt ?? '').getTime();
    if (!(now.getTime() - confirmed <= WITHDRAWAL_DAYS * 86_400_000)) {
      const until = sub.currentPeriodEnd ? ` e vale até ${sub.currentPeriodEnd.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : '';
      throw new ConflictException(`O seu plano não renova sozinho${until}. O reembolso integral vale só nos 7 primeiros dias.`);
    }
    return this.write(sub, { ...progress, refundRequestedAt: now.toISOString() });
  }

  // ------------------------------------------------------------ admin

  async list(adminId: string) {
    await this.assertAdmin(adminId);
    const rows = await this.prisma.subscription.findMany({
      where: { source: SubscriptionSource.MERCADO_PAGO, billingType: LINK_BILLING_TYPE },
      orderBy: { updatedAt: 'desc' },
      take: 300,
      include: { user: { select: { email: true, profile: { select: { firstName: true, lastName: true } } } } },
    });
    return rows.map((row) => ({
      id: row.id,
      email: row.user?.email ?? null,
      name: [row.user?.profile?.firstName, row.user?.profile?.lastName].filter(Boolean).join(' '),
      cycle: row.billingCycle,
      priceCents: row.priceCents,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      accessUntil: row.currentPeriodEnd?.toISOString() ?? null,
      ...linkProgress(row),
      operation: row.providerPaymentId ?? linkProgress(row).operation ?? null,
      stage: this.stage(row),
    }));
  }

  /** O pagamento está no painel do Mercado Pago: libera o período. Vale também se o aluno já cancelou o pedido. */
  async confirm(adminId: string, id: string, operation: string, now: Date = new Date()) {
    await this.assertAdmin(adminId);
    const sub = await this.find(id);
    const userId = sub.userId as string;
    if (sub.providerPaymentId) throw new ConflictException('Este pagamento já foi confirmado.');
    // Quem ainda tem acesso não perde os dias: o período novo começa no fim do atual.
    const { accessUntil } = await this.entitlements.resolve(userId, now);
    const start = accessUntil && accessUntil > now ? accessUntil : now;
    const progress: LinkProgress = { ...linkProgress(sub), operation, confirmedAt: now.toISOString() };
    delete progress.rejectedAt;
    try {
      // Dois cliques juntos: só um grava, então o período não dobra.
      const { count } = await this.prisma.subscription.updateMany({
        where: { id: sub.id, providerPaymentId: null },
        data: {
          status: SubscriptionStatus.ACTIVE, providerPaymentId: operation, canceledAt: null, invoiceUrl: null, note: JSON.stringify(progress),
          currentPeriodEnd: addMonths(start, sub.billingCycle === BillingCycle.YEARLY ? 12 : 1),
        },
      });
      if (!count) throw new ConflictException('Este pagamento já foi confirmado.');
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Este número de operação já liberou outra assinatura. Confira no Mercado Pago.');
      }
      throw error;
    }
    const earlier = await this.prisma.subscription.count({ where: { userId, id: { not: sub.id }, providerPaymentId: { not: null } } });
    await this.emails?.enqueue({
      kind: earlier ? 'subscription_renewed' : 'payment_confirmed', userId, dedupeKey: `payment:${operation}`, refs: { subscriptionId: sub.id, paymentId: operation },
    });
    return { confirmed: true };
  }

  /** Não achou o pagamento: o aluno vê o aviso e pode corrigir os dados. */
  async reject(adminId: string, id: string, now: Date = new Date()) {
    await this.assertAdmin(adminId);
    const sub = await this.find(id);
    if (!isAwaitingReview(sub)) throw new ConflictException('Este pagamento não está em conferência.');
    // A condição evita desfazer uma confirmação feita ao mesmo tempo.
    const { count } = await this.prisma.subscription.updateMany({
      where: { id: sub.id, providerPaymentId: null },
      data: { note: JSON.stringify({ ...linkProgress(sub), rejectedAt: now.toISOString() }) },
    });
    if (!count) throw new ConflictException('Este pagamento já foi confirmado.');
    return { rejected: true };
  }

  /** O dinheiro já foi devolvido no Mercado Pago: encerra o acesso. */
  async refunded(adminId: string, id: string, now: Date = new Date()) {
    await this.assertAdmin(adminId);
    const sub = await this.find(id);
    if (sub.status !== SubscriptionStatus.ACTIVE) throw new ConflictException('Esta assinatura não está ativa.');
    await this.prisma.subscription.update({
      where: { id: sub.id },
      data: { status: SubscriptionStatus.CANCELED, canceledAt: now, currentPeriodEnd: now, note: JSON.stringify({ ...linkProgress(sub), refundedAt: now.toISOString() }) },
    });
    await this.emails?.enqueue({ kind: 'payment_refunded', userId: sub.userId as string, dedupeKey: `refund:${sub.id}`, refs: { subscriptionId: sub.id } });
    return { refunded: true };
  }

  // ------------------------------------------------------------ internos

  private stage(sub: Subscription): 'REVIEW' | 'REFUND' | 'OPEN' | 'DONE' {
    if (isAwaitingReview(sub)) return 'REVIEW';
    if (sub.status === SubscriptionStatus.ACTIVE && linkProgress(sub).refundRequestedAt) return 'REFUND';
    return sub.status === SubscriptionStatus.PENDING ? 'OPEN' : 'DONE';
  }

  private write(sub: Subscription, progress: LinkProgress) {
    return this.prisma.subscription.update({ where: { id: sub.id }, data: { note: JSON.stringify(progress) } });
  }

  private async find(id: string): Promise<Subscription> {
    const sub = await this.prisma.subscription.findUnique({ where: { id } });
    if (!sub?.userId || !isLinkCharge(sub)) throw new NotFoundException('Pagamento não encontrado.');
    return sub;
  }

  private async assertAdmin(adminId: string) {
    const admin = await this.prisma.user.findUnique({ where: { id: adminId }, select: { accountType: true } });
    if (admin?.accountType !== AccountType.ADMIN) throw new ForbiddenException('Só a administração da Lumina confere pagamentos.');
  }
}
