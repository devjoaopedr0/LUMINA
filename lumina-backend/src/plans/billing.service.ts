import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { AccountType, BillingCycle, Prisma, PlanTier, Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import { timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { billingEmailFor } from '../mailer/billing-emails';
import { EmailService } from '../mailer/email.service';
import { UserWithProfile } from '../users/users.repository';
import { AsaasClient, asaasConfigFromEnv } from './asaas.client';
import { applyAsaasEvent, asaasReferenceOf, AsaasWebhookPayload } from './asaas-events';
import { AdminGrantDto, CardDto, CheckoutDto, LinkPaymentClaimDto } from './billing.dto';
import { cardDetails, chargeCentsOf, isCardSubscription, isYearlyCommitment, mercadoPagoPublicKeyFromEnv, refundUntil, yearlyChargeCents, YEARLY_CHARGES } from './card-subscription';
import { isValidCpfCnpj, onlyDigits } from './cpf-cnpj';
import { Entitlement, EntitlementsService } from './entitlements.service';
import { addMonths } from './founder-policy';
import { FoundersService } from './founders.service';
import { dayPeriod, TIER_LABELS } from './plan-limits';
import { isMercadoPagoRecurring } from './mercado-pago-recurring';
import { CardInput, MercadoPagoService } from './mercado-pago.service';
import { isPixCharge, pixDetails, reusablePix } from './pix-payment';
import { isAwaitingReview, isLinkCharge, linkProgress, paymentLinkFromEnv, PaymentLinksService } from './payment-links.service';
import { PlanUsageService } from './plan-usage.service';

const OPEN_STATUSES: SubscriptionStatus[] = [SubscriptionStatus.PENDING, SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE];
const STUDENT_TYPES: AccountType[] = [AccountType.STUDENT_INDEPENDENT, AccountType.STUDENT_INSTITUTION];

/** Arrependimento (CDC, art. 49): reembolso integral do anual nos 7 primeiros dias. */
export const YEARLY_WITHDRAWAL_DAYS = 7;
/** Renovação do anual fica disponível nos últimos 30 dias de acesso. */
export const RENEWAL_WINDOW_DAYS = 30;
/** O mês avulso (Mercado Pago) pode ser renovado na última semana. */
export const MONTHLY_RENEWAL_WINDOW_DAYS = 7;

const PAID_SOURCES: SubscriptionSource[] = [SubscriptionSource.ASAAS, SubscriptionSource.MERCADO_PAGO];

export type PaymentProvider = 'MERCADO_PAGO' | 'ASAAS';

/** Quem recebe as cobranças novas. As já criadas seguem no provedor delas. */
export function paymentProviderFromEnv(raw = process.env.PAYMENT_PROVIDER): PaymentProvider {
  return raw?.trim().toUpperCase() === 'ASAAS' ? 'ASAAS' : 'MERCADO_PAGO';
}

/** "29,90" ou "29.90" → 2990; null quando ausente ou inválido. */
export function priceCentsFromEnv(raw: string | undefined): number | null {
  if (!raw?.trim()) return null;
  const value = Number(raw.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
}

export const monthlyPriceCents = () => priceCentsFromEnv(process.env.PLAN_PREMIUM_MONTHLY_PRICE);
export const yearlyPriceCents = () => priceCentsFromEnv(process.env.PLAN_PREMIUM_YEARLY_PRICE);

/** Máximo de parcelas do anual (1 a 12; padrão 12). */
export function maxInstallmentsFromEnv(raw = process.env.PLAN_YEARLY_MAX_INSTALLMENTS): number {
  const value = Number(raw);
  return raw?.trim() && Number.isInteger(value) && value >= 1 ? Math.min(12, value) : 12;
}

export interface CheckoutOffer {
  available: boolean;
  /** `recurring`: renova todo mês até o aluno cancelar no app. */
  monthly: { priceCents: number; recurring: boolean } | null;
  yearly: { priceCents: number; maxInstallments: number; installmentCents: number; savingsCents: number | null; savingsPercent: number | null } | null;
  /** Ciclo sugerido na tela: o anual quando existe. */
  recommended: 'YEARLY' | 'MONTHLY' | null;
}

/** Ofertas configuradas; a economia do anual é contra 12 meses do mensal. */
export function checkoutOffer(isStudent: boolean, configured: boolean, monthlyCents: number | null, yearlyCents: number | null, maxInstallments: number, recurring = true): CheckoutOffer {
  const monthly = monthlyCents !== null ? { priceCents: monthlyCents, recurring } : null;
  const savings = monthlyCents !== null && yearlyCents !== null ? monthlyCents * 12 - yearlyCents : null;
  const hasSavings = savings !== null && savings > 0;
  const yearly =
    yearlyCents !== null
      ? {
          priceCents: yearlyCents,
          maxInstallments,
          installmentCents: Math.ceil(yearlyCents / maxInstallments),
          savingsCents: hasSavings ? savings : null,
          savingsPercent: hasSavings && monthlyCents ? Math.round((savings / (monthlyCents * 12)) * 100) : null,
        }
      : null;
  const available = isStudent && configured && (monthly !== null || yearly !== null);
  return { available, monthly, yearly, recommended: yearly ? 'YEARLY' : monthly ? 'MONTHLY' : null };
}

/** Comparação em tempo constante do token do webhook. */
export function webhookTokenMatches(received: string | undefined, expected: string | undefined): boolean {
  if (!received || !expected) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface SubscriptionView {
  id: string;
  tier: PlanTier;
  status: SubscriptionStatus;
  source: SubscriptionSource;
  billingType: string | null;
  billingCycle: BillingCycle;
  installmentCount: number | null;
  invoiceUrl: string | null;
  priceCents: number | null;
  currentPeriodEnd: string | null;
  canceledAt: string | null;
  founderNumber: number | null;
  /** Renova sozinha até ser cancelada. */
  recurring: boolean;
  /** Só nas assinaturas recorrentes do Mercado Pago. */
  autopay: {
    /** Cartão digitado no app (e não na página do Mercado Pago). */
    inApp: boolean;
    card: { brand: string | null; last4: string | null } | null;
    chargeCents: number | null;
    nextChargeAt: string | null;
    /** Cobranças feitas; no anual, também quantas o ano tem. */
    paidCount: number;
    totalCharges: number | null;
    refused: boolean;
    /** Anual: o ano em curso continua, mas não renova. */
    renewalOff: boolean;
    refundUntil: string | null;
  } | null;
  /** Só no Pix em aberto: código, imagem do QR e validade. */
  pix: { code: string; qr: string | null; expiresAt: string } | null;
  /** Só na cobrança por link fixo, que uma pessoa confere. */
  link: { claimedAt: string | null; rejectedAt: string | null; refundRequestedAt: string | null } | null;
}

function linkView(sub: Subscription): SubscriptionView['link'] {
  if (!isLinkCharge(sub)) return null;
  const { claimedAt = null, rejectedAt = null, refundRequestedAt = null } = linkProgress(sub);
  return { claimedAt, rejectedAt, refundRequestedAt };
}

function pixView(sub: Subscription): SubscriptionView['pix'] {
  const pix = sub.status === SubscriptionStatus.PENDING ? pixDetails(sub) : null;
  return pix && { code: pix.code, qr: pix.qr, expiresAt: pix.expiresAt };
}

function autopayView(sub: Subscription, now: Date): SubscriptionView['autopay'] {
  const inApp = isCardSubscription(sub);
  if (!inApp && !isMercadoPagoRecurring(sub)) return null;
  const details = cardDetails(sub);
  const paidCount = details.paidCount ?? 0;
  return {
    inApp,
    card: details.card ?? null,
    chargeCents: chargeCentsOf(sub),
    nextChargeAt: details.nextChargeAt ?? null,
    paidCount,
    totalCharges: isYearlyCommitment(sub) ? (details.endAfter ?? Math.floor(Math.max(0, paidCount - 1) / YEARLY_CHARGES) * YEARLY_CHARGES + YEARLY_CHARGES) : null,
    refused: !!details.refused,
    renewalOff: !!details.endAfter,
    refundUntil: refundUntil(sub, now)?.toISOString() ?? null,
  };
}

/** Mensal do Asaas ou assinatura do Mercado Pago. O anual em pagamento único e o link fixo não renovam. */
const isRecurring = (sub: Subscription) => (sub.source === SubscriptionSource.ASAAS && sub.billingCycle === BillingCycle.MONTHLY) || isMercadoPagoRecurring(sub) || isCardSubscription(sub);

function view(sub: Subscription, now: Date = new Date()): SubscriptionView {
  return {
    id: sub.id,
    tier: sub.tier,
    status: sub.status,
    source: sub.source,
    billingType: sub.billingType,
    billingCycle: sub.billingCycle,
    installmentCount: sub.installmentCount,
    invoiceUrl: sub.invoiceUrl,
    priceCents: sub.priceCents,
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
    canceledAt: sub.canceledAt?.toISOString() ?? null,
    founderNumber: sub.founderNumber,
    recurring: isRecurring(sub),
    autopay: autopayView(sub, now),
    pix: pixView(sub),
    link: linkView(sub),
  };
}

const cardInput = (dto: CardDto & { cardToken?: string }): CardInput | null =>
  dto.cardToken ? { token: dto.cardToken, brand: dto.cardBrand ?? null, last4: dto.cardLast4 ?? null, ...(dto.deviceId ? { deviceId: dto.deviceId } : {}) } : null;

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlements: EntitlementsService,
    private readonly usage: PlanUsageService,
    private readonly founders: FoundersService,
    // Só avisa: pedir um e-mail nunca falha nem muda a assinatura.
    @Optional() private readonly emails?: EmailService,
    @Optional() private readonly mercadoPago?: MercadoPagoService,
    @Optional() private readonly links?: PaymentLinksService,
  ) {}

  /** Null quando a cobrança não está configurada (sem chave do Asaas). */
  protected asaas(): AsaasClient | null {
    const config = asaasConfigFromEnv();
    return config ? new AsaasClient(config) : null;
  }

  /** Chave pública do Mercado Pago quando dá para digitar o cartão no app. */
  private cardKey(): string | null {
    return paymentProviderFromEnv() === 'MERCADO_PAGO' && this.mercadoPago?.configured() ? mercadoPagoPublicKeyFromEnv() : null;
  }

  // ------------------------------------------------------------ aluno

  async me(userId: string, now: Date = new Date()) {
    let billing = await this.currentPaidSubscription(userId);
    if (billing && isMercadoPagoRecurring(billing)) billing = (await this.mercadoPago?.reconcile(billing, now)) ?? billing;
    else if (billing?.status === SubscriptionStatus.PENDING) {
      // Antes de ler o plano: o pagamento pode ter acabado de ser aprovado.
      if (billing.source === SubscriptionSource.MERCADO_PAGO && !isLinkCharge(billing)) billing = (await this.mercadoPago?.reconcile(billing, now)) ?? billing;
      else if (!billing.invoiceUrl) billing = await this.refreshInvoiceUrl(billing);
    }
    const entitlement = await this.entitlements.resolve(userId, now);
    const provider = paymentProviderFromEnv();
    // No Mercado Pago, o anual sai pelo link fixo ou, sem link, pela API; o
    // mensal, pela API sempre que houver token (só assim dá para cancelar aqui).
    const byApi = provider === 'ASAAS' ? !!asaasConfigFromEnv() : !!this.mercadoPago?.configured();
    const manual = provider === 'MERCADO_PAGO' && !!(paymentLinkFromEnv(BillingCycle.MONTHLY) || paymentLinkFromEnv(BillingCycle.YEARLY));
    const payable = (cycle: BillingCycle) => !manual || byApi || !!paymentLinkFromEnv(cycle);
    const publicKey = this.cardKey();
    const yearly = yearlyPriceCents();
    return {
      tier: entitlement.tier,
      tierLabel: TIER_LABELS[entitlement.tier],
      source: entitlement.source,
      accessUntil: entitlement.accessUntil?.toISOString() ?? null,
      isStudent: entitlement.isStudent,
      access: entitlement.subscription ? view(entitlement.subscription, now) : null,
      billing: billing ? view(billing, now) : null,
      usage: await this.usage.usage(userId, entitlement, now),
      checkout: {
        provider,
        ...checkoutOffer(
          entitlement.isStudent,
          byApi || manual,
          payable(BillingCycle.MONTHLY) ? monthlyPriceCents() : null,
          payable(BillingCycle.YEARLY) ? yearlyPriceCents() : null,
          maxInstallmentsFromEnv(),
          provider === 'ASAAS' || byApi,
        ),
        // Com isto, o app pede o cartão nele mesmo. A chave é pública por natureza.
        card: publicKey ? { publicKey, yearlyChargeCents: yearly === null ? null : yearlyChargeCents(yearly), yearlyCharges: YEARLY_CHARGES } : null,
      },
      renewal: billing ? this.renewalInfo(billing, now) : null,
      founderCampaign: await this.founders.campaign(now),
    };
  }

  async checkout(user: UserWithProfile, dto: CheckoutDto, now: Date = new Date()) {
    if (!STUDENT_TYPES.includes(user.accountType)) {
      throw new ForbiddenException('O Premium individual é para contas de aluno.');
    }
    // No cadastro, o e-mail vem antes: recibo e senha dependem dele.
    if (user.signupStep && !user.emailVerified) throw new ForbiddenException('Confirme seu e-mail antes de assinar.');
    if (paymentProviderFromEnv() === 'MERCADO_PAGO') return this.checkoutMercadoPago(user, dto, now);
    const cpfCnpj = onlyDigits(dto.cpfCnpj ?? '');
    if (!isValidCpfCnpj(cpfCnpj)) throw new BadRequestException('CPF ou CNPJ inválido.');
    const cycle = dto.cycle === 'MONTHLY' ? BillingCycle.MONTHLY : BillingCycle.YEARLY;
    const yearly = cycle === BillingCycle.YEARLY;
    const asaas = this.asaas();
    const priceCents = yearly ? yearlyPriceCents() : monthlyPriceCents();
    if (!asaas || priceCents === null) {
      throw new ServiceUnavailableException(
        yearly ? 'O plano anual ainda não está disponível. Tente o mensal ou volte em breve.' : 'A assinatura ainda não está disponível. Tente novamente em breve.',
      );
    }
    const maxInstallments = maxInstallmentsFromEnv();
    const installments = yearly ? (dto.installments ?? maxInstallments) : null;
    if (installments !== null && (installments < 1 || installments > maxInstallments)) {
      throw new BadRequestException(`Escolha de 1 a ${maxInstallments} parcelas.`);
    }

    const open = await this.currentPaidSubscription(user.id);
    if (open && (open.status === SubscriptionStatus.ACTIVE || open.status === SubscriptionStatus.PAST_DUE) && !this.renewalInfo(open, now).canRenew) {
      throw new ConflictException('Você já tem o Premium. A renovação abre nos últimos 30 dias do seu plano.');
    }
    if (open?.status === SubscriptionStatus.PENDING) {
      // Mesma escolha: devolve a cobrança em aberto. Escolha diferente: troca.
      if (open.billingCycle === cycle && (!yearly || open.installmentCount === installments)) {
        return { subscription: view(await this.refreshInvoiceUrl(open)) };
      }
      await this.discardPending(open, now);
    }

    // Quem já tem acesso (fundador, concessão ou plano que está acabando) só
    // paga quando o acesso acaba.
    const entitlement: Entitlement = await this.entitlements.resolve(user.id, now);
    const firstDue = entitlement.tier !== PlanTier.FREE && entitlement.accessUntil && entitlement.accessUntil > now ? entitlement.accessUntil : now;
    const billingType = yearly ? 'CREDIT_CARD' : (dto.billingType ?? 'UNDEFINED');

    const local = await this.prisma.subscription.create({
      data: {
        userId: user.id,
        tier: PlanTier.PREMIUM,
        status: SubscriptionStatus.PENDING,
        source: SubscriptionSource.ASAAS,
        billingCycle: cycle,
        installmentCount: installments,
        billingType,
        priceCents,
      },
    });
    try {
      const previous = await this.prisma.subscription.findFirst({
        where: { userId: user.id, source: SubscriptionSource.ASAAS, providerCustomerId: { not: null } },
        orderBy: { createdAt: 'desc' },
        select: { providerCustomerId: true },
      });
      const name = [user.profile?.firstName, user.profile?.lastName].filter(Boolean).join(' ').trim() || user.email;
      const customerId =
        previous?.providerCustomerId ?? (await asaas.createCustomer({ name, email: user.email, cpfCnpj, externalReference: user.id })).id;

      if (yearly) {
        const count = installments ?? 1;
        const payment = await asaas.createInstallmentPayment({
          customer: customerId,
          installmentCount: count,
          totalValue: priceCents / 100,
          dueDate: dayPeriod(firstDue),
          description: `Lumina Premium anual${count > 1 ? ` em ${count}x` : ''}`,
          externalReference: local.id,
        });
        const saved = await this.prisma.subscription.update({
          where: { id: local.id },
          data: { providerCustomerId: customerId, providerInstallmentId: payment.installment ?? payment.id, invoiceUrl: payment.invoiceUrl ?? null },
        });
        await this.emails?.enqueue({ kind: 'subscription_started', userId: user.id, dedupeKey: `started:${local.id}`, refs: { subscriptionId: local.id } });
        return { subscription: view(saved) };
      }

      const remote = await asaas.createSubscription({
        customer: customerId,
        billingType,
        value: priceCents / 100,
        nextDueDate: dayPeriod(firstDue),
        cycle: 'MONTHLY',
        description: 'Lumina Premium (mensal)',
        externalReference: local.id,
      });
      const saved = await this.prisma.subscription.update({
        where: { id: local.id },
        data: { providerCustomerId: customerId, providerSubscriptionId: remote.id },
      });
      await this.emails?.enqueue({ kind: 'subscription_started', userId: user.id, dedupeKey: `started:${local.id}`, refs: { subscriptionId: local.id } });
      return { subscription: view(await this.refreshInvoiceUrl(saved)) };
    } catch (error) {
      await this.prisma.subscription.delete({ where: { id: local.id } }).catch(() => undefined);
      throw error;
    }
  }

  private async checkoutMercadoPago(user: UserWithProfile, dto: CheckoutDto, now: Date) {
    const card = cardInput(dto);
    if (card && !this.cardKey()) throw new ServiceUnavailableException('O pagamento com cartão no app não está disponível agora.');
    const cycle = dto.cycle === 'MONTHLY' ? BillingCycle.MONTHLY : BillingCycle.YEARLY;
    const priceCents = cycle === BillingCycle.YEARLY ? yearlyPriceCents() : monthlyPriceCents();
    // Um link fixo não diz de quem é a assinatura, então não dá para cancelar por
    // aqui: com a API configurada, o mensal nunca usa o link.
    const pix = !card && dto.billingType === 'PIX' && !!this.mercadoPago?.configured();
    const recurring = !pix && cycle === BillingCycle.MONTHLY && !!this.mercadoPago?.configured();
    // Com o pagamento dentro do app, nada mais depende de conferência manual.
    const link = this.links && !recurring && !card && !pix && !this.cardKey() ? paymentLinkFromEnv(cycle) : null;
    if ((!link && !this.mercadoPago?.configured()) || priceCents === null) {
      throw new ServiceUnavailableException('Este plano ainda não está disponível. Tente novamente em breve.');
    }
    let open = await this.currentPaidSubscription(user.id);
    // Trocar de plano logo depois de pagar não pode gerar outra cobrança.
    if (open?.source === SubscriptionSource.MERCADO_PAGO && !isLinkCharge(open)) open = (await this.mercadoPago?.reconcile(open, now, true)) ?? open;
    if (open && open.status === SubscriptionStatus.PAST_DUE && isMercadoPagoRecurring(open)) {
      throw new ConflictException('A última cobrança da sua assinatura não foi aprovada. Troque o cartão em "Meu plano" para continuar.');
    }
    if (open && (open.status === SubscriptionStatus.ACTIVE || open.status === SubscriptionStatus.PAST_DUE) && !this.renewalInfo(open, now).canRenew) {
      throw new ConflictException('Você já tem o Premium. A renovação abre quando o seu período estiver perto do fim.');
    }
    if (open?.status === SubscriptionStatus.PENDING) {
      if (isLinkCharge(open) && isAwaitingReview(open)) throw new ConflictException('Seu pagamento está em conferência. Espere a confirmação antes de escolher outro plano.');
      if (isCardSubscription(open) && !open.providerSubscriptionId) {
        throw new ConflictException('Ainda estamos confirmando a sua assinatura com o Mercado Pago. Espere alguns minutos antes de tentar de novo, para não pagar duas vezes.');
      }
      if (isMercadoPagoRecurring(open) && !open.invoiceUrl) {
        throw new ConflictException('Seu cartão já foi cadastrado e a primeira cobrança está em andamento. Espere a confirmação ou cancele antes de escolher outro plano.');
      }
      if (pix && reusablePix(open, cycle, priceCents, now)) return { subscription: view(open, now) };
      // A assinatura mensal é refeita: o e-mail de quem paga pode ter mudado.
      const sameWay = !recurring && !card && !pix && !isMercadoPagoRecurring(open) && (link ? open.invoiceUrl === link : !isLinkCharge(open));
      if (open.source === SubscriptionSource.MERCADO_PAGO && open.billingCycle === cycle && open.priceCents === priceCents && open.invoiceUrl && sameWay) {
        return { subscription: view(open) };
      }
      await this.discardPending(open, now);
    }
    if (link && this.links) return { subscription: view(await this.links.start(user.id, cycle, priceCents, link)) };
    if (!this.mercadoPago) throw new ServiceUnavailableException('O provedor de pagamento não está configurado.');
    if (pix) return { subscription: view(await this.mercadoPago.startPix(user.id, cycle, priceCents, user.email, now), now) };
    if (recurring || card) {
      const { accessUntil } = await this.entitlements.resolve(user.id, now);
      const startAt = accessUntil && accessUntil.getTime() - now.getTime() > 3_600_000 ? accessUntil : null;
      if (card) return { subscription: view(await this.mercadoPago.startCard(user.id, cycle, priceCents, card, dto.payerEmail?.trim() || user.email, startAt, now), now) };
      return { subscription: view(await this.mercadoPago.startRecurring(user.id, priceCents, dto.payerEmail?.trim() || user.email, startAt)) };
    }
    return { subscription: view(await this.mercadoPago.start(user.id, cycle, priceCents, maxInstallmentsFromEnv())) };
  }

  /** Assinatura recorrente do Mercado Pago em aberto. */
  private async openRecurring(userId: string): Promise<Subscription> {
    const open = await this.currentPaidSubscription(userId);
    if (!open || !isMercadoPagoRecurring(open)) throw new NotFoundException('Você não tem uma assinatura no cartão.');
    return open;
  }

  async changeCard(userId: string, dto: CardDto & { cardToken: string }, now: Date = new Date()) {
    if (!this.mercadoPago || !this.cardKey()) throw new ServiceUnavailableException('A troca do cartão no app não está disponível agora.');
    const open = await this.openRecurring(userId);
    if (open.status === SubscriptionStatus.CANCELED) throw new ConflictException('Esta assinatura já foi cancelada.');
    return { subscription: view(await this.mercadoPago.changeCard(open, cardInput(dto) as CardInput, now), now) };
  }

  async payments(userId: string) {
    if (!this.mercadoPago) throw new ServiceUnavailableException('O provedor de pagamento não está configurado.');
    return this.mercadoPago.payments(await this.openRecurring(userId));
  }

  /** O aluno avisa que pagou pelo link fixo. */
  async claimLinkPayment(userId: string, dto: LinkPaymentClaimDto) {
    if (!this.links) throw new ServiceUnavailableException('O pagamento por link não está configurado.');
    return { subscription: view(await this.links.claim(userId, dto.payerName, dto.operation)) };
  }

  private async cancelLink(sub: Subscription, now: Date) {
    // Se já pagou, o pedido continua na fila da administração mesmo cancelado.
    if (sub.status === SubscriptionStatus.PENDING) return { subscription: view(await this.discardPending(sub, now)) };
    if (!this.links) throw new ServiceUnavailableException('O pagamento por link não está configurado.');
    return { subscription: view(await this.links.requestRefund(sub, now)), refundRequested: true };
  }

  private async cancelMercadoPago(sub: Subscription, now: Date, refund: boolean) {
    if (!this.mercadoPago) throw new ServiceUnavailableException('O provedor de pagamento não está configurado.');
    if (sub.status === SubscriptionStatus.PENDING) {
      const current = await this.mercadoPago.reconcile(sub, now, true);
      if (current.status === SubscriptionStatus.CANCELED) return { subscription: view(current) };
      if (current.status !== SubscriptionStatus.PENDING) {
        throw new ConflictException('Seu pagamento acabou de ser confirmado. Atualize a página para ver o plano.');
      }
      return { subscription: view(await this.mercadoPago.discard(sub, now)) };
    }
    if (isMercadoPagoRecurring(sub)) {
      if (refund) {
        // O número de cobranças precisa estar em dia antes de devolver dinheiro.
        const current = await this.mercadoPago.reconcile(sub, now, true);
        if (!refundUntil(current, now) || !current.providerPaymentId) {
          throw new ConflictException('O reembolso integral vale só nos 7 primeiros dias depois do primeiro pagamento.');
        }
        const returned = await this.mercadoPago.withdraw(current, now);
        await this.notifyCancelled(sub.userId as string, sub.id);
        return { subscription: view(returned, now), refunded: true };
      }
      // Anual já em cobrança: são 12, e cancelar só desliga a renovação.
      if (isYearlyCommitment(sub) && sub.providerPaymentId) {
        const kept = await this.mercadoPago.turnOffRenewal(await this.mercadoPago.reconcile(sub, now, true), now);
        await this.emails?.enqueue({ kind: 'annual_renewal_off', userId: sub.userId as string, dedupeKey: `annual-off:${sub.id}`, refs: { subscriptionId: sub.id } });
        return { subscription: view(kept, now), renewalOff: true };
      }
      const ended = await this.mercadoPago.cancelRecurring(sub, now);
      await this.notifyCancelled(sub.userId as string, sub.id);
      return { subscription: view(ended) };
    }
    const refunded = await this.mercadoPago.refund(sub, now);
    await this.notifyCancelled(sub.userId as string, sub.id);
    return { subscription: view(refunded), refunded: true };
  }

  /**
   * Mensal: encerra a recorrência; o que já foi pago vale até o fim.
   * Anual no cartão (Mercado Pago): desliga a renovação; as 12 cobranças seguem.
   * Com `refund`, nos 7 primeiros dias, devolve o valor e encerra na hora.
   * Anual em pagamento único: sem pagamento, remove a cobrança; pago há até 7 dias, estorna tudo
   * (direito de arrependimento); depois disso não há o que cancelar, porque o
   * anual não renova sozinho.
   */
  async cancel(userId: string, now: Date = new Date(), refund = false) {
    const open = await this.currentPaidSubscription(userId);
    if (!open) throw new NotFoundException('Você não tem assinatura ativa para cancelar.');
    if (open.status === SubscriptionStatus.CANCELED) throw new ConflictException('Esta assinatura já foi cancelada.');
    if (isLinkCharge(open)) return this.cancelLink(open, now);
    if (open.source === SubscriptionSource.MERCADO_PAGO) return this.cancelMercadoPago(open, now, refund);
    const asaas = this.asaas();
    if (!asaas) throw new ServiceUnavailableException('O provedor de pagamento não está configurado.');

    if (open.billingCycle === BillingCycle.YEARLY) {
      if (open.status === SubscriptionStatus.PENDING) {
        return { subscription: view(await this.discardPending(open, now)) };
      }
      if (now.getTime() - open.createdAt.getTime() > YEARLY_WITHDRAWAL_DAYS * 86_400_000) {
        const until = open.currentPeriodEnd ? ` e vale até ${open.currentPeriodEnd.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : '';
        throw new ConflictException(`O plano anual não renova sozinho${until}. O reembolso integral vale só nos 7 primeiros dias.`);
      }
      if (open.providerInstallmentId) {
        if ((open.installmentCount ?? 1) > 1) await asaas.refundInstallment(open.providerInstallmentId);
        else await asaas.refundPayment(open.providerInstallmentId);
      }
      const refunded = await this.prisma.subscription.update({
        where: { id: open.id },
        data: { status: SubscriptionStatus.CANCELED, canceledAt: now, currentPeriodEnd: now, invoiceUrl: null },
      });
      await this.notifyCancelled(userId, open.id);
      return { subscription: view(refunded), refunded: true };
    }

    if (open.providerSubscriptionId) await asaas.deleteSubscription(open.providerSubscriptionId);
    const updated = await this.prisma.subscription.update({
      where: { id: open.id },
      data: { status: SubscriptionStatus.CANCELED, canceledAt: now, invoiceUrl: null },
    });
    await this.notifyCancelled(userId, open.id);
    return { subscription: view(updated) };
  }

  private async notifyCancelled(userId: string, subscriptionId: string) {
    await this.emails?.enqueue({ kind: 'subscription_cancelled', userId, dedupeKey: `cancelled:${subscriptionId}`, refs: { subscriptionId } });
  }

  /** Renovação: o anual (e o mensal cancelado) pode ser renovado no fim do acesso. */
  private renewalInfo(sub: Subscription, now: Date) {
    const end = sub.currentPeriodEnd;
    const paid = sub.status === SubscriptionStatus.ACTIVE || sub.status === SubscriptionStatus.PAST_DUE || sub.status === SubscriptionStatus.CANCELED;
    const mercadoPago = sub.source === SubscriptionSource.MERCADO_PAGO;
    const recurring = isRecurring(sub) && sub.status !== SubscriptionStatus.CANCELED;
    const windowDays = mercadoPago && sub.billingCycle === BillingCycle.MONTHLY ? MONTHLY_RENEWAL_WINDOW_DAYS : RENEWAL_WINDOW_DAYS;
    const canRenew = paid && !recurring && !!end && end.getTime() - now.getTime() <= windowDays * 86_400_000;
    return { canRenew, endsAt: end?.toISOString() ?? null };
  }

  /** Desfaz uma cobrança ainda não paga, no provedor dela e aqui. */
  private async discardPending(sub: Subscription, now: Date): Promise<Subscription> {
    if (sub.source === SubscriptionSource.MERCADO_PAGO && this.mercadoPago) return this.mercadoPago.discard(sub, now);
    const asaas = this.asaas();
    if (asaas) {
      if (sub.providerSubscriptionId) await asaas.deleteSubscription(sub.providerSubscriptionId);
      else if (sub.providerInstallmentId) {
        if ((sub.installmentCount ?? 1) > 1) await asaas.deleteInstallment(sub.providerInstallmentId);
        else await asaas.deletePayment(sub.providerInstallmentId);
      }
    }
    return this.prisma.subscription.update({
      where: { id: sub.id },
      data: { status: SubscriptionStatus.CANCELED, canceledAt: now, invoiceUrl: null },
    });
  }

  // ------------------------------------------------------------ webhook

  async handleAsaasWebhook(token: string | undefined, payload: AsaasWebhookPayload, now: Date = new Date()) {
    if (!webhookTokenMatches(token, process.env.ASAAS_WEBHOOK_TOKEN?.trim())) {
      throw new UnauthorizedException('Token do webhook inválido.');
    }
    if (!payload?.id || !payload?.event) throw new BadRequestException('Evento sem id ou tipo.');

    // Grava antes de processar: o Asaas entrega "pelo menos uma vez".
    let event = await this.prisma.paymentWebhookEvent.findUnique({
      where: { provider_eventId: { provider: 'ASAAS', eventId: payload.id } },
    });
    if (event?.processedAt) return { received: true, duplicate: true };
    if (!event) {
      try {
        event = await this.prisma.paymentWebhookEvent.create({
          data: { provider: 'ASAAS', eventId: payload.id, type: payload.event.slice(0, 60), payload: payload as unknown as Prisma.InputJsonValue },
        });
      } catch (error) {
        // Entrega simultânea do mesmo evento: a outra requisição processa.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { received: true, duplicate: true };
        throw error;
      }
    }

    const markDone = (note: string | null) =>
      this.prisma.paymentWebhookEvent.update({ where: { id: event.id }, data: { processedAt: now, error: note } });

    try {
      const ref = asaasReferenceOf(payload);
      const local = await this.findLocal(ref);
      if (!local) {
        const label = ref.subscriptionId ?? ref.chargeId ?? ref.externalReference;
        await markDone(label ? `assinatura ${label} desconhecida` : null);
        return { received: true };
      }
      const patch = applyAsaasEvent(local, payload, now);
      if (patch) await this.prisma.subscription.update({ where: { id: local.id }, data: patch });
      const email = local.userId ? billingEmailFor(local, payload, patch !== null) : null;
      if (email) await this.emails?.enqueue({ ...email, userId: local.userId as string });
      await markDone(null);
      return { received: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.paymentWebhookEvent.update({ where: { id: event.id }, data: { error: message.slice(0, 500) } }).catch(() => undefined);
      this.logger.error(`Webhook ${payload.id} (${payload.event}) falhou: ${message}`);
      // 500 faz o Asaas reenviar; o evento continua gravado sem processedAt.
      throw new HttpException('Falha ao processar o evento.', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  // ------------------------------------------------------------ admin

  private async assertAdmin(adminId: string) {
    const admin = await this.prisma.user.findUnique({ where: { id: adminId }, select: { accountType: true } });
    if (admin?.accountType !== AccountType.ADMIN) throw new ForbiddenException('Só a administração da Lumina gerencia planos.');
  }

  async adminList(adminId: string) {
    await this.assertAdmin(adminId);
    const rows = await this.prisma.subscription.findMany({
      orderBy: { createdAt: 'desc' },
      take: 300,
      include: { user: { select: { email: true } }, institution: { select: { name: true } } },
    });
    return {
      founderCampaign: await this.founders.campaign(),
      subscriptions: rows.map((row) => ({ ...view(row), email: row.user?.email ?? null, institution: row.institution?.name ?? null, note: isPixCharge(row) ? null : row.note })),
    };
  }

  async adminGrant(adminId: string, dto: AdminGrantDto, now: Date = new Date()) {
    await this.assertAdmin(adminId);
    const currentPeriodEnd = dto.endsAt ? new Date(dto.endsAt) : dto.months ? addMonths(now, dto.months) : null;
    if (currentPeriodEnd && currentPeriodEnd <= now) throw new BadRequestException('A data de fim precisa estar no futuro.');

    if (dto.institutionId) {
      const institution = await this.prisma.institution.findUnique({ where: { id: dto.institutionId }, select: { id: true } });
      if (!institution) throw new NotFoundException('Instituição não encontrada.');
      const created = await this.prisma.subscription.create({
        data: { institutionId: institution.id, tier: PlanTier.INSTITUTIONAL, status: SubscriptionStatus.ACTIVE, source: SubscriptionSource.MANUAL, currentPeriodEnd, note: dto.note.trim() },
      });
      return view(created);
    }

    const user = await this.prisma.user.findUnique({ where: { email: dto.email!.trim().toLowerCase() }, select: { id: true, accountType: true } });
    if (!user) throw new NotFoundException('Usuário não encontrado.');
    if (!STUDENT_TYPES.includes(user.accountType)) throw new BadRequestException('O Premium individual é só para contas de aluno.');
    const created = await this.prisma.subscription.create({
      data: { userId: user.id, tier: PlanTier.PREMIUM, status: SubscriptionStatus.ACTIVE, source: SubscriptionSource.MANUAL, currentPeriodEnd, note: dto.note.trim() },
    });
    await this.emails?.enqueue({ kind: 'access_granted', userId: user.id, dedupeKey: `granted:${created.id}`, refs: { subscriptionId: created.id } });
    return view(created);
  }

  /** Revoga concessão manual ou de fundador. Assinatura paga se cancela pelo aluno ou no Asaas. */
  async adminRevoke(adminId: string, subscriptionId: string, now: Date = new Date()) {
    await this.assertAdmin(adminId);
    const sub = await this.prisma.subscription.findUnique({ where: { id: subscriptionId } });
    if (!sub) throw new NotFoundException('Concessão não encontrada.');
    if (PAID_SOURCES.includes(sub.source)) throw new BadRequestException('Assinatura paga: cancele pela conta do aluno ou no provedor de pagamento.');
    const updated = await this.prisma.subscription.update({
      where: { id: sub.id },
      data: { status: SubscriptionStatus.CANCELED, canceledAt: now, currentPeriodEnd: now },
    });
    return view(updated);
  }

  // ------------------------------------------------------------ internos

  /** Assinatura local do evento: pela assinatura, pelo parcelamento/cobrança ou pela referência. */
  private async findLocal(ref: ReturnType<typeof asaasReferenceOf>): Promise<Subscription | null> {
    if (ref.subscriptionId) return this.prisma.subscription.findUnique({ where: { providerSubscriptionId: ref.subscriptionId } });
    if (ref.chargeId) {
      const byCharge = await this.prisma.subscription.findUnique({ where: { providerInstallmentId: ref.chargeId } });
      if (byCharge) return byCharge;
    }
    if (ref.externalReference && /^[0-9a-f-]{36}$/i.test(ref.externalReference)) {
      const byReference = await this.prisma.subscription.findUnique({ where: { id: ref.externalReference } });
      if (byReference?.source === SubscriptionSource.ASAAS) return byReference;
    }
    return null;
  }

  /** Assinatura paga mais recente ainda aberta (ou cancelada com acesso). */
  private async currentPaidSubscription(userId: string): Promise<Subscription | null> {
    const open = await this.prisma.subscription.findFirst({
      where: { userId, source: { in: PAID_SOURCES }, status: { in: OPEN_STATUSES } },
      orderBy: { createdAt: 'desc' },
    });
    if (open) return open;
    return this.prisma.subscription.findFirst({
      where: { userId, source: { in: PAID_SOURCES }, status: SubscriptionStatus.CANCELED, currentPeriodEnd: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Busca o link da cobrança em aberto (a 1ª pode demorar a ser gerada). */
  private async refreshInvoiceUrl(sub: Subscription): Promise<Subscription> {
    const asaas = this.asaas();
    const installmentId = sub.billingCycle === BillingCycle.YEARLY && (sub.installmentCount ?? 1) > 1 ? sub.providerInstallmentId : null;
    if (!asaas || (!sub.providerSubscriptionId && !installmentId)) return sub;
    try {
      const payments = sub.providerSubscriptionId
        ? await asaas.listSubscriptionPayments(sub.providerSubscriptionId)
        : await asaas.listInstallmentPayments(installmentId as string);
      const openPayment = payments.find((p) => (p.status === 'PENDING' || p.status === 'OVERDUE') && p.invoiceUrl);
      if (!openPayment?.invoiceUrl || openPayment.invoiceUrl === sub.invoiceUrl) return sub;
      return await this.prisma.subscription.update({ where: { id: sub.id }, data: { invoiceUrl: openPayment.invoiceUrl } });
    } catch (error) {
      this.logger.warn(`Link da cobrança indisponível (${sub.id}): ${error instanceof Error ? error.message : error}`);
      return sub;
    }
  }
}
