import { ConflictException, Injectable, Logger, Optional, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { BillingCycle, PlanTier, Prisma, Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { EmailService } from '../mailer/email.service';
import { EntitlementsService } from './entitlements.service';
import { addMonths } from './founder-policy';
import { MercadoPagoClient, MercadoPagoError, MercadoPagoPayment, mercadoPagoTokenFromEnv } from './mercado-pago.client';
import { MercadoPagoNotification, MercadoPagoSignedRequest, mercadoPagoSignatureMatches, notifiedPaymentId, paymentMismatch } from './mercado-pago-events';

const UUID = /^[0-9a-f-]{36}$/i;
/** Arrependimento (CDC, art. 49), contado da aprovação do pagamento. */
const WITHDRAWAL_DAYS = 7;
/** A tela consulta a cada poucos segundos; o Mercado Pago, no máximo a cada 15 s. */
const RECONCILE_EVERY_MS = 15_000;

/**
 * Premium pago pelo Mercado Pago: pagamento único por período (um mês ou um
 * ano), sem renovação automática.
 *
 * Quem libera é sempre a consulta do pagamento na API deles, feita quando
 * chega um aviso ou quando o aluno volta à tela do plano. Nem o endereço de
 * retorno nem o conteúdo do aviso valem como prova.
 */
@Injectable()
export class MercadoPagoService {
  private readonly logger = new Logger(MercadoPagoService.name);
  private readonly checkedAt = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    @Optional() private readonly emails?: EmailService,
  ) {}

  configured(): boolean {
    return mercadoPagoTokenFromEnv() !== null;
  }

  protected client(): MercadoPagoClient | null {
    const token = mercadoPagoTokenFromEnv();
    return token ? new MercadoPagoClient(token) : null;
  }

  private required(): MercadoPagoClient {
    const client = this.client();
    if (!client) throw new ServiceUnavailableException('O provedor de pagamento não está configurado.');
    return client;
  }

  /** Cria a cobrança e o link de pagamento só deste aluno. */
  async start(userId: string, cycle: BillingCycle, priceCents: number, maxInstallments: number): Promise<Subscription> {
    const client = this.required();
    const yearly = cycle === BillingCycle.YEARLY;
    const local = await this.prisma.subscription.create({
      data: { userId, tier: PlanTier.PREMIUM, status: SubscriptionStatus.PENDING, source: SubscriptionSource.MERCADO_PAGO, billingCycle: cycle, priceCents },
    });
    let saved: Subscription;
    try {
      const preference = await client.createPreference(
        {
          items: [{ id: yearly ? 'premium-anual' : 'premium-mensal', title: `Lumina Premium: ${yearly ? '12 meses' : '1 mês'}`, quantity: 1, currency_id: 'BRL', unit_price: priceCents / 100 }],
          external_reference: local.id,
          payment_methods: { installments: yearly ? maxInstallments : 1 },
          ...this.backUrls(),
        },
        local.id,
      );
      if (!preference.id || !preference.init_point?.startsWith('https://')) throw new MercadoPagoError('O Mercado Pago não devolveu o link do pagamento. Tente de novo em instantes.');
      saved = await this.prisma.subscription.update({ where: { id: local.id }, data: { providerPreferenceId: preference.id, invoiceUrl: preference.init_point } });
    } catch (error) {
      await this.prisma.subscription.delete({ where: { id: local.id } }).catch(() => undefined);
      throw error;
    }
    await this.emails?.enqueue({ kind: 'subscription_started', userId, dedupeKey: `started:${local.id}`, refs: { subscriptionId: local.id } });
    return saved;
  }

  /** O Mercado Pago só aceita retorno por HTTPS: no computador local, sem retorno. */
  private backUrls() {
    const base = process.env.FRONTEND_URL?.trim().replace(/\/+$/, '');
    if (!base?.startsWith('https://')) return {};
    const url = `${base}/app/plano`;
    return { back_urls: { success: url, pending: url, failure: url }, auto_return: 'approved' };
  }

  /** Desfaz uma cobrança não paga. Se alguém pagar o link antigo mesmo assim, o acesso é liberado. */
  async discard(sub: Subscription, now: Date): Promise<Subscription> {
    await this.closeLink(sub, now);
    return this.prisma.subscription.update({ where: { id: sub.id }, data: { status: SubscriptionStatus.CANCELED, canceledAt: now, invoiceUrl: null } });
  }

  private async closeLink(sub: Subscription, now: Date) {
    if (!sub.providerPreferenceId) return;
    try {
      await this.client()?.expirePreference(sub.providerPreferenceId, now);
    } catch (error) {
      this.logger.warn(`Link ${sub.id} não foi encerrado: ${error instanceof Error ? error.message : error}`);
    }
  }

  /** Já pago: estorna tudo até 7 dias depois da aprovação. */
  async refund(sub: Subscription, now: Date): Promise<Subscription> {
    const client = this.required();
    const payment = sub.providerPaymentId ? await client.getPayment(sub.providerPaymentId) : null;
    const approvedAt = payment?.date_approved ? new Date(payment.date_approved).getTime() : NaN;
    if (!payment || !(now.getTime() - approvedAt <= WITHDRAWAL_DAYS * 86_400_000)) {
      const until = sub.currentPeriodEnd ? ` e vale até ${sub.currentPeriodEnd.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : '';
      throw new ConflictException(`O seu plano não renova sozinho${until}. O reembolso integral vale só nos 7 primeiros dias.`);
    }
    if (payment.status !== 'refunded') await client.refundPayment(String(payment.id), sub.id);
    return this.endAccess(sub.id, now);
  }

  private endAccess(id: string, now: Date) {
    return this.prisma.subscription.update({ where: { id }, data: { status: SubscriptionStatus.CANCELED, canceledAt: now, currentPeriodEnd: now, invoiceUrl: null } });
  }

  /**
   * Procura o pagamento de uma cobrança em aberto, para não depender só do
   * aviso. Uma falha aqui não derruba a tela: a cobrança continua pendente.
   */
  async reconcile(sub: Subscription, now: Date, force = false): Promise<Subscription> {
    const client = this.client();
    if (!client || sub.status !== SubscriptionStatus.PENDING) return sub;
    if (!force && now.getTime() - (this.checkedAt.get(sub.id) ?? 0) < RECONCILE_EVERY_MS) return sub;
    if (this.checkedAt.size > 1000) this.checkedAt.clear();
    this.checkedAt.set(sub.id, now.getTime());
    try {
      const paid = (await client.findPayments(sub.id)).find((payment) => payment.status === 'approved');
      if (!paid) return sub;
      await this.apply(paid, now);
      return (await this.prisma.subscription.findUnique({ where: { id: sub.id } })) ?? sub;
    } catch (error) {
      this.logger.warn(`Conferência da cobrança ${sub.id} falhou: ${error instanceof Error ? error.message : error}`);
      return sub;
    }
  }

  async handleWebhook(request: MercadoPagoSignedRequest & { type: string | undefined }, body: MercadoPagoNotification, now: Date = new Date()) {
    if (!mercadoPagoSignatureMatches(request, process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim())) {
      throw new UnauthorizedException('Assinatura do aviso inválida.');
    }
    const type = (request.type ?? body?.type ?? 'desconhecido').slice(0, 60);
    const paymentId = notifiedPaymentId(type, request.dataId, body ?? {});
    if (!paymentId) return { received: true };

    // Repetido não é pulado: cada aviso relê o estado atual, e aplicar o mesmo
    // estado duas vezes não muda nada. A tabela serve de registro.
    const key = { provider: 'MERCADO_PAGO', eventId: `${type}:${paymentId}:${body?.id ?? request.requestId ?? ''}`.slice(0, 200) };
    const log = async (data: { processedAt?: Date; error: string | null }) => {
      try {
        await this.prisma.paymentWebhookEvent.upsert({
          where: { provider_eventId: key },
          create: { ...key, type, payload: { paymentId, action: body?.action ?? null } as Prisma.InputJsonValue, ...data },
          update: data,
        });
      } catch (error) {
        this.logger.warn(`Registro do aviso ${key.eventId} falhou: ${error instanceof Error ? error.message : error}`);
      }
    };
    try {
      const payment = await this.required().getPayment(paymentId);
      await log({ processedAt: now, error: await this.apply(payment, now) });
    } catch (error) {
      if (error instanceof MercadoPagoError && error.upstreamStatus === 404) {
        // É o caso do "Simular notificação" do painel, que manda um pagamento inventado.
        await log({ processedAt: now, error: 'pagamento não encontrado' });
        return { received: true };
      }
      await log({ error: (error instanceof Error ? error.message : String(error)).slice(0, 500) });
      // A resposta de erro faz o Mercado Pago reenviar.
      throw error;
    }
    return { received: true };
  }

  /** Aplica o estado atual de um pagamento. Devolve a observação para o registro. */
  private async apply(payment: MercadoPagoPayment, now: Date): Promise<string | null> {
    const paymentId = String(payment.id);
    const reference = payment.external_reference ?? '';
    const sub = UUID.test(reference) ? await this.prisma.subscription.findUnique({ where: { id: reference } }) : null;
    if (!sub || !sub.userId || sub.source !== SubscriptionSource.MERCADO_PAGO) return 'pagamento sem assinatura correspondente';
    const refs = { subscriptionId: sub.id, paymentId };

    if (payment.status === 'approved') {
      if (sub.providerPaymentId === paymentId) return null;
      if (sub.providerPaymentId) return this.attention(`pagamento ${paymentId} em dobro na assinatura ${sub.id}: conferir estorno`);
      const mismatch = paymentMismatch(payment, sub.priceCents);
      if (mismatch) return this.attention(`pagamento ${paymentId} não liberado (${mismatch})`);
      return this.activate(sub, sub.userId, payment, refs, now);
    }
    if ((payment.status === 'refunded' || payment.status === 'charged_back') && sub.providerPaymentId === paymentId) {
      if (sub.currentPeriodEnd && sub.currentPeriodEnd > now) await this.endAccess(sub.id, now);
      if (payment.status === 'refunded') await this.emails?.enqueue({ kind: 'payment_refunded', userId: sub.userId, dedupeKey: `refund:${sub.id}`, refs });
      return payment.status === 'charged_back' ? this.attention(`pagamento ${paymentId} contestado: acesso encerrado`) : null;
    }
    if (payment.status === 'rejected' && sub.status === SubscriptionStatus.PENDING) {
      await this.emails?.enqueue({ kind: 'payment_refused', userId: sub.userId, dedupeKey: `refused:${paymentId}`, refs });
    }
    return null;
  }

  private attention(note: string): string {
    this.logger.error(note);
    return note;
  }

  private async activate(sub: Subscription, userId: string, payment: MercadoPagoPayment, refs: { subscriptionId: string; paymentId: string }, now: Date): Promise<null> {
    // Quem ainda tem acesso não perde os dias: o período novo começa no fim do atual.
    const { accessUntil } = await this.entitlements.resolve(userId, now);
    const start = accessUntil && accessUntil > now ? accessUntil : now;
    const yearly = sub.billingCycle === BillingCycle.YEARLY;
    // Aviso e tela podem chegar juntos: só um grava, então o período não dobra.
    const { count } = await this.prisma.subscription.updateMany({
      where: { id: sub.id, providerPaymentId: null },
      data: {
        status: SubscriptionStatus.ACTIVE,
        providerPaymentId: refs.paymentId,
        currentPeriodEnd: addMonths(start, yearly ? 12 : 1),
        canceledAt: null,
        invoiceUrl: null,
        billingType: payment.payment_type_id?.slice(0, 20) ?? null,
        installmentCount: yearly ? (payment.installments ?? null) : null,
      },
    });
    if (!count) return null;
    const earlier = await this.prisma.subscription.count({ where: { userId, id: { not: sub.id }, providerPaymentId: { not: null } } });
    await this.emails?.enqueue({ kind: earlier ? 'subscription_renewed' : 'payment_confirmed', userId, dedupeKey: `payment:${refs.paymentId}`, refs });
    // Evita que o mesmo link seja pago outra vez.
    await this.closeLink(sub, now);
    return null;
  }
}
