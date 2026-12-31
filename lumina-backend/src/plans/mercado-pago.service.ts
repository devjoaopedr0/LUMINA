import { BadRequestException, ConflictException, Injectable, Logger, Optional, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { BillingCycle, PlanTier, Prisma, Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { EmailService } from '../mailer/email.service';
import { EntitlementsService } from './entitlements.service';
import { CARD_BILLING_TYPE, CardDetails, cardDetails, endOfYearCharge, isCardSubscription, isYearlyCommitment, YEARLY_CHARGES, yearlyChargeCents } from './card-subscription';
import { addMonths } from './founder-policy';
import { MercadoPagoClient, MercadoPagoError, MercadoPagoPayment, mercadoPagoTokenFromEnv } from './mercado-pago.client';
import { MercadoPagoNotification, MercadoPagoSignedRequest, mercadoPagoSignatureMatches, notifiedPaymentId, notifiedRecurring, paymentMismatch } from './mercado-pago-events';
import { isPixCharge, PIX_BILLING_TYPE, PIX_VALID_MS, PixDetails, pixDetails } from './pix-payment';
import { isMercadoPagoRecurring, MercadoPagoPreapproval, recurringNeedsSync, recurringState } from './mercado-pago-recurring';

const UUID = /^[0-9a-f-]{36}$/i;
/** Arrependimento (CDC, art. 49), contado da aprovação do pagamento. */
const WITHDRAWAL_DAYS = 7;
/** A tela consulta a cada poucos segundos; o Mercado Pago, no máximo a cada 15 s. */
const RECONCILE_EVERY_MS = 15_000;
/** A tarefa de renovação pega carona em requisições: não pode passar muito disso. */
const SWEEP_BUDGET_MS = 60_000;
/** Sem resposta do Mercado Pago ao assinar: depois disso, se nada apareceu lá, o pedido é desfeito. */
const UNCONFIRMED_MS = 30 * 60_000;

/** O que o navegador recebe do Mercado Pago no lugar do cartão. */
export interface CardInput {
  token: string;
  brand: string | null;
  last4: string | null;
  /** Identificação do aparelho, usada por eles contra fraude. */
  deviceId?: string;
}

const deviceHeader = (card: CardInput): Record<string, string> => (card.deviceId ? { 'X-meli-session-id': card.deviceId } : {});
const cardError = (error: unknown) =>
  error instanceof MercadoPagoError && error.cardRefused ? new BadRequestException('O cartão não foi aceito. Confira os dados ou use outro cartão de crédito.') : error;

/**
 * Premium pago pelo Mercado Pago. Com o cartão digitado no app, o mensal e o
 * anual (12 cobranças) são assinaturas (regras em card-subscription.ts e
 * mercado-pago-recurring.ts). Pela página deles, o mensal também é assinatura e
 * o anual é um pagamento único.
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

  /** Pix com o QR na nossa tela. Pagamento único: quem libera é a mesma conferência dos outros pagamentos. */
  async startPix(userId: string, cycle: BillingCycle, priceCents: number, payerEmail: string, now: Date): Promise<Subscription> {
    const client = this.required();
    const local = await this.prisma.subscription.create({
      data: { userId, tier: PlanTier.PREMIUM, status: SubscriptionStatus.PENDING, source: SubscriptionSource.MERCADO_PAGO, billingType: PIX_BILLING_TYPE, billingCycle: cycle, priceCents },
    });
    let saved: Subscription;
    try {
      const expiresAt = new Date(now.getTime() + PIX_VALID_MS).toISOString();
      const payment = await client.createPayment(
        {
          transaction_amount: priceCents / 100,
          description: `Lumina Premium: ${cycle === BillingCycle.YEARLY ? '12 meses' : '1 mês'}`,
          payment_method_id: 'pix',
          external_reference: local.id,
          date_of_expiration: expiresAt.replace('Z', '+00:00'),
          payer: { email: payerEmail },
        },
        local.id,
      );
      const data = payment.point_of_interaction?.transaction_data;
      if (!payment.id || !data?.qr_code) throw new MercadoPagoError('O Mercado Pago não devolveu o código Pix. Tente de novo ou use outra forma de pagamento.');
      const details: PixDetails = { paymentId: String(payment.id), code: data.qr_code, qr: data.qr_code_base64 ?? null, expiresAt };
      saved = await this.prisma.subscription.update({ where: { id: local.id }, data: { note: JSON.stringify(details) } });
    } catch (error) {
      // Ninguém viu o código: sem ele não há como pagar, então o pedido pode sumir.
      await this.prisma.subscription.delete({ where: { id: local.id } }).catch(() => undefined);
      if (error instanceof MercadoPagoError && !error.uncertain) throw new ServiceUnavailableException('O Pix não está disponível agora. Use outra forma de pagamento.');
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

  /**
   * Assina com o cartão digitado no app. Uma falha de rede aqui não pode virar
   * cobrança em dobro: sem saber se a assinatura nasceu, o pedido fica em aberto
   * e é resolvido pela busca ou pelo aviso, em vez de liberar outra tentativa.
   */
  async startCard(userId: string, cycle: BillingCycle, priceCents: number, card: CardInput, payerEmail: string, startAt: Date | null, now: Date): Promise<Subscription> {
    const client = this.required();
    const back = this.backUrls().back_urls?.success;
    if (!back) throw new ServiceUnavailableException('A assinatura no cartão precisa do endereço do app em HTTPS.');
    const yearly = cycle === BillingCycle.YEARLY;
    const chargeCents = yearly ? yearlyChargeCents(priceCents) : priceCents;
    const details: CardDetails = { card: { brand: card.brand, last4: card.last4 } };
    const local = await this.prisma.subscription.create({
      data: {
        userId, tier: PlanTier.PREMIUM, status: SubscriptionStatus.PENDING, source: SubscriptionSource.MERCADO_PAGO, billingType: CARD_BILLING_TYPE, billingCycle: cycle,
        installmentCount: yearly ? YEARLY_CHARGES : null, priceCents: yearly ? chargeCents * YEARLY_CHARGES : priceCents, note: JSON.stringify(details),
      },
    });
    const undo = () => this.prisma.subscription.delete({ where: { id: local.id } }).catch(() => undefined);
    // Dois cliques ou duas abas: quem encontra outro pedido em aberto desiste.
    const twin = await this.prisma.subscription.count({
      where: { userId, id: { not: local.id }, billingType: CARD_BILLING_TYPE, status: { in: [SubscriptionStatus.PENDING, SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE] } },
    });
    if (twin) {
      await undo();
      throw new ConflictException('Já existe uma assinatura sua em andamento. Atualize a página para ver a situação.');
    }

    let saved: Subscription = local;
    let remoteId: string | null = null;
    try {
      const remote = await client.createPreapproval(
        {
          reason: `Lumina Premium ${yearly ? 'anual (12 cobranças mensais)' : 'mensal'}`,
          external_reference: local.id,
          payer_email: payerEmail,
          card_token_id: card.token,
          back_url: back,
          status: 'authorized',
          auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: chargeCents / 100, currency_id: 'BRL', ...(startAt ? { start_date: startAt.toISOString() } : {}) },
        },
        { 'X-Idempotency-Key': local.id, ...deviceHeader(card) },
      );
      remoteId = remote.id || null;
      if (!remoteId) throw new MercadoPagoError('O Mercado Pago não confirmou a assinatura.');
      saved = await this.prisma.subscription.update({ where: { id: local.id }, data: { providerSubscriptionId: remoteId } });
    } catch (error) {
      if (remoteId) {
        await client.cancelPreapproval(remoteId).catch(() => undefined);
        await undo();
        throw error;
      }
      if (!(error instanceof MercadoPagoError) || !error.uncertain) {
        await undo();
        throw cardError(error);
      }
      this.logger.warn(`Assinatura ${local.id} sem confirmação do Mercado Pago: fica em aberto até a conferência.`);
      saved = await this.settle(local, now).catch(() => local);
    }
    await this.emails?.enqueue({ kind: 'subscription_started', userId, dedupeKey: `started:${local.id}`, refs: { subscriptionId: local.id } });
    return saved;
  }

  /** Assinatura no cartão que ficou sem resposta: procura lá e liga ao pedido, ou desfaz o pedido. */
  private async settle(sub: Subscription, now: Date): Promise<Subscription> {
    const remote = await this.required().findPreapproval(sub.id);
    if (remote) await this.attach(sub, remote, now);
    else if (now.getTime() - sub.createdAt.getTime() > UNCONFIRMED_MS) {
      await this.prisma.subscription.updateMany({ where: { id: sub.id, status: SubscriptionStatus.PENDING, providerSubscriptionId: null }, data: { status: SubscriptionStatus.CANCELED, canceledAt: now } });
    }
    return (await this.prisma.subscription.findUnique({ where: { id: sub.id } })) ?? sub;
  }

  /** Liga a assinatura de lá ao pedido daqui. Se o aluno já tinha desistido, encerra a de lá. */
  private async attach(sub: Subscription, remote: MercadoPagoPreapproval, now: Date): Promise<string | null> {
    const { count } = await this.prisma.subscription.updateMany({ where: { id: sub.id, status: SubscriptionStatus.PENDING, providerSubscriptionId: null }, data: { providerSubscriptionId: remote.id } });
    const current = await this.prisma.subscription.findUnique({ where: { id: sub.id } });
    if (count && current) return this.sync(current, now);
    if (current?.providerSubscriptionId === remote.id) return null;
    if (remote.status !== 'cancelled') await this.required().cancelPreapproval(remote.id);
    return this.attention(`assinatura ${remote.id} encerrada: o pedido ${sub.id} já não valia; conferir se houve cobrança`);
  }

  /** Muda os dados guardados sem apagar o que outra requisição gravou no meio. */
  private async changeDetails(id: string, change: (details: CardDetails) => CardDetails): Promise<Subscription> {
    for (let attempt = 0; attempt < 5; attempt++) {
      const sub = await this.prisma.subscription.findUnique({ where: { id } });
      if (!sub) break;
      const note = JSON.stringify(change(cardDetails(sub)));
      const { count } = await this.prisma.subscription.updateMany({ where: { id, note: sub.note }, data: { note } });
      if (count) return { ...sub, note };
    }
    throw new ConflictException('Sua assinatura estava sendo atualizada. Tente de novo.');
  }

  /** Troca o cartão sem mexer no plano nem nas datas. */
  async changeCard(sub: Subscription, card: CardInput, now: Date): Promise<Subscription> {
    const client = this.required();
    const id = sub.providerSubscriptionId as string;
    try {
      await client.updatePreapproval(id, { card_token_id: card.token }, deviceHeader(card));
    } catch (error) {
      throw cardError(error);
    }
    const saved = await this.changeDetails(sub.id, (details) => ({ ...details, card: { brand: card.brand, last4: card.last4 }, refused: false }));
    // Parada por falta de pagamento: com o cartão novo, volta a cobrar.
    const remote = await client.getPreapproval(id).catch(() => null);
    if (remote?.status === 'paused') await client.updatePreapproval(id, { status: 'authorized' });
    return this.reconcile(saved, now, true);
  }

  /** Anual: as cobranças do ano continuam; depois da última, a assinatura termina. */
  async turnOffRenewal(sub: Subscription, now: Date): Promise<Subscription> {
    const saved = await this.changeDetails(sub.id, (details) =>
      details.endAfter ? details : { ...details, renewalOffAt: now.toISOString(), endAfter: endOfYearCharge(details.paidCount ?? 0) },
    );
    const { paidCount = 0, endAfter = Infinity } = cardDetails(saved);
    return paidCount >= endAfter ? this.cancelRecurring(saved, now) : saved;
  }

  /** Arrependimento: devolve a primeira cobrança e encerra tudo. */
  async withdraw(sub: Subscription, now: Date): Promise<Subscription> {
    const client = this.required();
    const payment = await client.getPayment(sub.providerPaymentId as string);
    // Primeiro a devolução: se ela falhar, a assinatura continua aberta e dá para tentar de novo.
    if (payment.status !== 'refunded') await client.refundPayment(String(payment.id), sub.id);
    await this.endRecurrence(sub);
    return this.endAccess(sub.id, now);
  }

  /** Cobranças de uma assinatura, da mais nova para a mais antiga. */
  async payments(sub: Subscription) {
    const charges = await this.required().findCharges({ preapproval_id: sub.providerSubscriptionId as string });
    const label = (status: string | null | undefined) =>
      status === 'approved' ? 'PAID' : status === 'refunded' || status === 'charged_back' ? 'REFUNDED' : status === 'rejected' ? 'REFUSED' : 'PENDING';
    return charges
      .filter((charge) => charge.preapproval_id === sub.providerSubscriptionId && charge.payment?.id)
      .map((charge) => ({ id: String(charge.id), date: charge.debit_date ?? charge.date_created ?? null, amountCents: Math.round(Number(charge.transaction_amount) * 100), status: label(charge.payment?.status) }))
      .sort((a, b) => new Date(b.date ?? 0).getTime() - new Date(a.date ?? 0).getTime());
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
    const { patch, details, newPaymentId, refusedPaymentId, attention } = recurringState(sub, remote, charges, now);
    // Se outra requisição mudou a linha no meio (ex.: cancelou), esta leitura não vale mais.
    const { count } = await this.prisma.subscription.updateMany({ where: { id: sub.id, status: sub.status, providerPaymentId: sub.providerPaymentId, note: sub.note }, data: patch });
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
      // Última cobrança do ano feita: falta cerca de um mês para o anual renovar.
      if (newPaymentId && isYearlyCommitment(sub) && !details.endAfter && (details.paidCount ?? 0) % YEARLY_CHARGES === 0) {
        await this.emails?.enqueue({ kind: 'annual_renewal_notice', userId, dedupeKey: `annual-renewal:${sub.id}:${details.paidCount}`, refs });
      }
    }
    // Se falhar, `endDue` fica gravado e a próxima rodada tenta de novo, bem antes da cobrança seguinte.
    if (count && details.endDue) await this.cancelRecurring(sub, now);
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
        OR: [
          { billingType: CARD_BILLING_TYPE, providerSubscriptionId: null, status: SubscriptionStatus.PENDING },
          { providerSubscriptionId: { not: null }, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE] }, note: { contains: '"endDue":true' } },
          { providerSubscriptionId: { not: null }, status: SubscriptionStatus.PENDING, createdAt: { gte: days(-3) } },
          { providerSubscriptionId: { not: null }, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE] }, OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gte: days(-60), lte: days(4) } }] },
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
      await (sub.providerSubscriptionId ? this.sync(sub, now) : this.settle(sub, now)).catch((error) => this.logger.warn(`Renovação ${sub.id} não conferida: ${error instanceof Error ? error.message : error}`));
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
    return this.prisma.subscription.update({ where: { id: sub.id }, data: { status: SubscriptionStatus.CANCELED, canceledAt: now, invoiceUrl: null, ...(isPixCharge(sub) ? { note: null } : {}) } });
  }

  private async closeLink(sub: Subscription, now: Date) {
    const pix = pixDetails(sub);
    if (pix) await this.client()?.cancelPayment(pix.paymentId).catch((error) => this.logger.warn(`Pix ${sub.id} não foi encerrado: ${error instanceof Error ? error.message : error}`));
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
    if (!client || !(recurring ? (force && sub.status !== SubscriptionStatus.CANCELED) || recurringNeedsSync(sub, now) : sub.status === SubscriptionStatus.PENDING)) return sub;
    if (!force && now.getTime() - (this.checkedAt.get(sub.id) ?? 0) < RECONCILE_EVERY_MS) return sub;
    if (this.checkedAt.size > 1000) this.checkedAt.clear();
    this.checkedAt.set(sub.id, now.getTime());
    try {
      if (!recurring && isCardSubscription(sub)) return await this.settle(sub, now);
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
    if (sub) return isMercadoPagoRecurring(sub) ? this.sync(sub, now) : 'assinatura desconhecida';
    // Pode ser a de um pedido que ficou sem resposta na hora de assinar.
    const remote = remoteId ? await this.required().getPreapproval(remoteId) : null;
    const reference = remote?.external_reference ?? '';
    const waiting = UUID.test(reference) ? await this.prisma.subscription.findUnique({ where: { id: reference } }) : null;
    return remote && waiting && isCardSubscription(waiting) ? this.attach(waiting, remote, now) : 'assinatura desconhecida';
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
        ...(isPixCharge(sub) ? { note: null } : {}),
      },
    });
    if (!count) return null;
    const earlier = await this.prisma.subscription.count({ where: { userId, id: { not: sub.id }, providerPaymentId: { not: null } } });
    await this.emails?.enqueue({ kind: earlier ? 'subscription_renewed' : 'payment_confirmed', userId, dedupeKey: `payment:${refs.paymentId}`, refs });
    // Evita que o mesmo link seja pago outra vez. O Pix só pode ser pago uma vez.
    if (!isPixCharge(sub)) await this.closeLink(sub, now);
    return null;
  }
}
