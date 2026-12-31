import { ConflictException, Injectable, Logger, Optional, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { BillingCycle, PlanTier, Prisma, Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { EmailService } from '../mailer/email.service';
import { EntitlementsService } from './entitlements.service';
import { addMonths } from './founder-policy';
import { MercadoPagoClient, MercadoPagoError, MercadoPagoPayment, mercadoPagoTokenFromEnv } from './mercado-pago.client';
import { MercadoPagoNotification, MercadoPagoSignedRequest, mercadoPagoSignatureMatches, notifiedPaymentId, notifiedRecurring, paymentMismatch } from './mercado-pago-events';
import { isMercadoPagoRecurring, recurringNeedsSync, recurringState } from './mercado-pago-recurring';

const UUID = /^[0-9a-f-]{36}$/i;
/** Arrependimento (CDC, art. 49), contado da aprovação do pagamento. */
const WITHDRAWAL_DAYS = 7;
/** A tela consulta a cada poucos segundos; o Mercado Pago, no máximo a cada 15 s. */
const RECONCILE_EVERY_MS = 15_000;
/** A tarefa de renovação pega carona em requisições: não pode passar muito disso. */
const SWEEP_BUDGET_MS = 60_000;

/**
 * Premium pago pelo Mercado Pago. O anual é um pagamento único, sem renovação
 * automática. O mensal é uma assinatura que renova até o aluno cancelar aqui
 * no app (regras em mercado-pago-recurring.ts).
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

  /**
   * Mensal: cria a assinatura e devolve a página em que o aluno cadastra o
   * cartão. O e-mail precisa ser o da conta do Mercado Pago de quem paga; ele
   * é só repassado, não fica guardado. Quem ainda tem acesso (`startAt`) só é
   * cobrado quando ele acabar.
   */
  async startRecurring(userId: string, priceCents: number, payerEmail: string, startAt: Date | null): Promise<Subscription> {
    const client = this.required();
    const back = this.backUrls().back_urls?.success;
    if (!back) throw new ServiceUnavailableException('A assinatura mensal precisa do endereço do app em HTTPS.');
    const local = await this.prisma.subscription.create({
      data: { userId, tier: PlanTier.PREMIUM, status: SubscriptionStatus.PENDING, source: SubscriptionSource.MERCADO_PAGO, billingCycle: BillingCycle.MONTHLY, priceCents },
    });
    let remoteId: string | null = null;
    let saved: Subscription;
    try {
      const remote = await client.createPreapproval({
        reason: 'Lumina Premium mensal',
        external_reference: local.id,
        payer_email: payerEmail,
        back_url: back,
        status: 'pending',
        auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: priceCents / 100, currency_id: 'BRL', ...(startAt ? { start_date: startAt.toISOString() } : {}) },
      });
      remoteId = remote.id || null;
      if (!remoteId || !remote.init_point?.startsWith('https://')) throw new MercadoPagoError('O Mercado Pago não devolveu a página da assinatura. Tente de novo em instantes.');
      saved = await this.prisma.subscription.update({ where: { id: local.id }, data: { providerSubscriptionId: remoteId, invoiceUrl: remote.init_point } });
    } catch (error) {
      if (remoteId) await client.cancelPreapproval(remoteId).catch(() => undefined);
      await this.prisma.subscription.delete({ where: { id: local.id } }).catch(() => undefined);
      throw error;
    }
    await this.emails?.enqueue({ kind: 'subscription_started', userId, dedupeKey: `started:${local.id}`, refs: { subscriptionId: local.id } });
    return saved;
  }

  /** Encerra a renovação. O que já foi pago vale até o fim do período. */
  async cancelRecurring(sub: Subscription, now: Date): Promise<Subscription> {
    await this.endRecurrence(sub);
    return this.prisma.subscription.update({ where: { id: sub.id }, data: { status: SubscriptionStatus.CANCELED, canceledAt: now, invoiceUrl: null } });
  }

  /** Só devolve quando não há mais cobrança futura: aqui uma falha não pode ser ignorada. */
  private async endRecurrence(sub: Subscription) {
    const id = sub.providerSubscriptionId as string;
    const client = this.required();
    try {
      await client.cancelPreapproval(id);
    } catch (error) {
      const remote = await client.getPreapproval(id).catch(() => null);
      if (remote?.status !== 'cancelled') throw error;
    }
  }

  /** Relê a assinatura e as cobranças no Mercado Pago e ajusta o acesso. */
  private async sync(sub: Subscription, now: Date): Promise<string | null> {
    const client = this.required();
    const id = sub.providerSubscriptionId as string;
    const [remote, charges] = await Promise.all([client.getPreapproval(id), client.findCharges({ preapproval_id: id })]);
    const { patch, newPaymentId, refusedPaymentId, attention } = recurringState(sub, remote, charges, now);
    // Se outra requisição mudou a linha no meio (ex.: cancelou), esta leitura não vale mais.
    const { count } = await this.prisma.subscription.updateMany({ where: { id: sub.id, status: sub.status, providerPaymentId: sub.providerPaymentId }, data: patch });
    const userId = sub.userId;
    if (count && userId) {
      const refs = { subscriptionId: sub.id };
      if (newPaymentId) {
        const earlier = sub.providerPaymentId || (await this.prisma.subscription.count({ where: { userId, id: { not: sub.id }, providerPaymentId: { not: null } } }));
        await this.emails?.enqueue({ kind: earlier ? 'subscription_renewed' : 'payment_confirmed', userId, dedupeKey: `payment:${newPaymentId}`, refs: { ...refs, paymentId: newPaymentId } });
      }
      if (refusedPaymentId && patch.status !== SubscriptionStatus.CANCELED) {
        await this.emails?.enqueue({ kind: 'payment_refused', userId, dedupeKey: `refused:${refusedPaymentId}`, refs: { ...refs, paymentId: refusedPaymentId } });
      }
      if (patch.status === SubscriptionStatus.CANCELED && sub.status !== SubscriptionStatus.CANCELED) {
        await this.emails?.enqueue({ kind: 'subscription_cancelled', userId, dedupeKey: `cancelled:${sub.id}`, refs });
      }
    }
    return attention ? this.attention(attention) : null;
  }

  /**
   * Renovações: procura as cobranças novas de quem está perto do fim do
   * período, para o acesso não depender só dos avisos do Mercado Pago.
   */
  async syncDue(now: Date = new Date()): Promise<number> {
    if (!this.configured()) return 0;
    const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
    const rows = await this.prisma.subscription.findMany({
      where: {
        source: SubscriptionSource.MERCADO_PAGO,
        providerSubscriptionId: { not: null },
        OR: [
          { status: SubscriptionStatus.PENDING, createdAt: { gte: days(-3) } },
          { status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE] }, OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gte: days(-60), lte: days(4) } }] },
        ],
      },
      take: 1000,
    });
    // Ordem sorteada: se o tempo acabar, não ficam sempre os mesmos para trás.
    const queue = rows.map((sub) => ({ sub, order: Math.random() })).sort((a, b) => a.order - b.order);
    const deadline = Date.now() + SWEEP_BUDGET_MS;
    let done = 0;
    for (const { sub } of queue) {
      if (Date.now() > deadline) {
        this.logger.warn(`Renovações: ${queue.length - done} assinaturas ficaram para a próxima rodada.`);
        break;
      }
      done++;
      await this.sync(sub, now).catch((error) => this.logger.warn(`Renovação ${sub.id} não conferida: ${error instanceof Error ? error.message : error}`));
    }
    return done;
  }

  /** O Mercado Pago só aceita retorno por HTTPS: no computador local, sem retorno. */
  private backUrls(): { back_urls?: { success: string; pending: string; failure: string }; auto_return?: string } {
    const base = process.env.FRONTEND_URL?.trim().replace(/\/+$/, '');
    if (!base?.startsWith('https://')) return {};
    const url = `${base}/app/plano`;
    return { back_urls: { success: url, pending: url, failure: url }, auto_return: 'approved' };
  }

  /** Desfaz uma cobrança não paga. Se alguém pagar o link antigo mesmo assim, o acesso é liberado. */
  async discard(sub: Subscription, now: Date): Promise<Subscription> {
    if (isMercadoPagoRecurring(sub)) return this.cancelRecurring(sub, now);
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
    const recurring = isMercadoPagoRecurring(sub);
    if (!client || !(recurring ? recurringNeedsSync(sub, now) : sub.status === SubscriptionStatus.PENDING)) return sub;
    if (!force && now.getTime() - (this.checkedAt.get(sub.id) ?? 0) < RECONCILE_EVERY_MS) return sub;
    if (this.checkedAt.size > 1000) this.checkedAt.clear();
    this.checkedAt.set(sub.id, now.getTime());
    try {
      if (recurring) {
        await this.sync(sub, now);
        return (await this.prisma.subscription.findUnique({ where: { id: sub.id } })) ?? sub;
      }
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
    const recurring = notifiedRecurring(type, request.dataId);
    const subject = paymentId ?? recurring?.id;
    if (!subject) return { received: true };

    // Repetido não é pulado: cada aviso relê o estado atual, e aplicar o mesmo
    // estado duas vezes não muda nada. A tabela serve de registro.
    const key = { provider: 'MERCADO_PAGO', eventId: `${type}:${subject}:${body?.id ?? request.requestId ?? ''}`.slice(0, 200) };
    const log = async (data: { processedAt?: Date; error: string | null }) => {
      try {
        await this.prisma.paymentWebhookEvent.upsert({
          where: { provider_eventId: key },
          create: { ...key, type, payload: { ...(paymentId ? { paymentId } : { id: subject }), action: body?.action ?? null } as Prisma.InputJsonValue, ...data },
          update: data,
        });
      } catch (error) {
        this.logger.warn(`Registro do aviso ${key.eventId} falhou: ${error instanceof Error ? error.message : error}`);
      }
    };
    try {
      const note = paymentId ? await this.apply(await this.required().getPayment(paymentId), now) : recurring ? await this.applyRecurring(recurring, now) : null;
      await log({ processedAt: now, error: note });
    } catch (error) {
      if (error instanceof MercadoPagoError && error.upstreamStatus === 404) {
        // É o caso do "Simular notificação" do painel, que manda um pagamento inventado.
        await log({ processedAt: now, error: 'não encontrado no Mercado Pago' });
        return { received: true };
      }
      await log({ error: (error instanceof Error ? error.message : String(error)).slice(0, 500) });
      // A resposta de erro faz o Mercado Pago reenviar.
      throw error;
    }
    return { received: true };
  }

  private async applyRecurring({ kind, id }: { kind: 'preapproval' | 'charge'; id: string }, now: Date): Promise<string | null> {
    const remoteId = kind === 'preapproval' ? id : (await this.required().getCharge(id)).preapproval_id;
    const sub = remoteId ? await this.prisma.subscription.findUnique({ where: { providerSubscriptionId: remoteId } }) : null;
    return sub && isMercadoPagoRecurring(sub) ? this.sync(sub, now) : 'assinatura desconhecida';
  }

  /** Aplica o estado atual de um pagamento. Devolve a observação para o registro. */
  private async apply(payment: MercadoPagoPayment, now: Date): Promise<string | null> {
    const paymentId = String(payment.id);
    const reference = payment.external_reference ?? '';
    let sub = UUID.test(reference) ? await this.prisma.subscription.findUnique({ where: { id: reference } }) : null;
    if (!sub) {
      // O pagamento de uma mensalidade pode vir sem a nossa referência.
      const remoteId = (await this.required().findCharges({ payment_id: paymentId }))[0]?.preapproval_id;
      if (remoteId) sub = await this.prisma.subscription.findUnique({ where: { providerSubscriptionId: remoteId } });
    }
    if (sub && isMercadoPagoRecurring(sub)) return this.sync(sub, now);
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
