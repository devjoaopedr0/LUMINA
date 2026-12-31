/**
 * Assinaturas recorrentes do Mercado Pago (`/preapproval`): o mensal e o
 * anual em 12 cobranças. Regras puras.
 *
 * O estado local é sempre recalculado a partir do que está lá: a assinatura e
 * a lista de cobranças dela. Aplicar o mesmo estado duas vezes não muda nada.
 */
import { Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';
import { CardDetails, cardDetails, chargeCentsOf } from './card-subscription';
import { addMonths } from './founder-policy';

/** Folga depois do vencimento: o Mercado Pago pode tentar o cartão de novo. */
export const RECURRING_GRACE_DAYS = 3;
/** Quanto antes do fim do acesso já vale procurar a cobrança seguinte. */
const LOOK_AHEAD_DAYS = 4;
const DAY_MS = 86_400_000;

export interface MercadoPagoPreapproval {
  id: string;
  /** pending (sem cartão), authorized, paused ou cancelled (definitivo). */
  status: string;
  init_point?: string | null;
  external_reference?: string | null;
  next_payment_date?: string | null;
  auto_recurring?: { start_date?: string | null } | null;
}

/** Cada cobrança mensal ("fatura") de uma assinatura. */
export interface MercadoPagoCharge {
  id: number | string;
  preapproval_id?: string | null;
  status?: string;
  debit_date?: string | null;
  date_created?: string | null;
  transaction_amount?: number | string | null;
  currency_id?: string | null;
  payment?: { id?: number | string | null; status?: string | null } | null;
}

type Local = Pick<Subscription, 'status' | 'source' | 'currentPeriodEnd' | 'canceledAt' | 'invoiceUrl' | 'priceCents' | 'providerPaymentId' | 'billingType' | 'billingCycle' | 'note'>;

export const isMercadoPagoRecurring = (sub: Pick<Subscription, 'source' | 'providerSubscriptionId'>) =>
  sub.source === SubscriptionSource.MERCADO_PAGO && !!sub.providerSubscriptionId;

/** Vale consultar o Mercado Pago agora? Falta pagar ou a próxima cobrança já pode ter saído. */
export function recurringNeedsSync(sub: Pick<Subscription, 'status' | 'currentPeriodEnd' | 'note'>, now: Date): boolean {
  if (sub.status === SubscriptionStatus.CANCELED) return false;
  if (cardDetails(sub).endDue) return true;
  if (sub.status === SubscriptionStatus.PENDING || !sub.currentPeriodEnd) return true;
  return sub.currentPeriodEnd.getTime() - now.getTime() <= LOOK_AHEAD_DAYS * DAY_MS;
}

export interface RecurringState {
  patch: Pick<Subscription, 'status' | 'currentPeriodEnd' | 'canceledAt' | 'invoiceUrl' | 'providerPaymentId' | 'note'>;
  details: CardDetails;
  /** Pagamento aprovado que ainda não estava registrado. */
  newPaymentId: string | null;
  refusedPaymentId: string | null;
  attention: string | null;
}

const when = (charge: MercadoPagoCharge) => new Date(charge.debit_date ?? charge.date_created ?? NaN).getTime();
const paymentId = (charge: MercadoPagoCharge) => (charge.payment?.id ? String(charge.payment.id) : null);

export function recurringState(sub: Local, remote: MercadoPagoPreapproval, charges: MercadoPagoCharge[], now: Date): RecurringState {
  const own = charges.filter((c) => c.preapproval_id === remote.id && Number.isFinite(when(c))).sort((a, b) => when(b) - when(a));
  const approved = own.filter((c) => c.payment?.status === 'approved' && paymentId(c));
  const due = chargeCentsOf(sub);
  const rightValue = (c: MercadoPagoCharge) => c.currency_id === 'BRL' && due !== null && Math.round(Number(c.transaction_amount) * 100) >= due;
  const valid = approved.filter(rightValue);
  const revoked = own.some((c) => c.payment?.status === 'refunded' || c.payment?.status === 'charged_back');
  const newest = valid[0];
  const newestId = newest ? paymentId(newest) : null;
  const newPaymentId = newestId && newestId !== sub.providerPaymentId ? newestId : null;
  const lastCharge = own.find((c) => c.status !== 'scheduled');
  const refused = lastCharge?.payment?.status === 'rejected' || lastCharge?.status === 'recycling';

  const paidUntil = newest ? new Date(addMonths(new Date(when(newest)), 1).getTime() + RECURRING_GRACE_DAYS * DAY_MS) : null;
  const canceled = sub.status === SubscriptionStatus.CANCELED;
  let currentPeriodEnd = sub.currentPeriodEnd;
  if (revoked) {
    // Só o estorno encurta: vale o que sobrou pago ou, sem nada, acaba agora.
    const left = paidUntil ?? now;
    if (currentPeriodEnd && currentPeriodEnd > left) currentPeriodEnd = left;
    else if (newPaymentId && paidUntil) currentPeriodEnd = paidUntil;
  } else if (paidUntil && (!canceled || newPaymentId) && (!currentPeriodEnd || paidUntil > currentPeriodEnd)) {
    currentPeriodEnd = paidUntil;
  }

  const startsLater = new Date(remote.auto_recurring?.start_date ?? NaN).getTime() > now.getTime();
  let status: SubscriptionStatus;
  if (canceled || remote.status === 'cancelled') status = SubscriptionStatus.CANCELED;
  else if (!newest && !revoked && sub.status === SubscriptionStatus.PENDING) {
    // Quem já tinha Premium cadastra o cartão agora e só paga quando ele acabar.
    status = remote.status === 'authorized' && startsLater && !own.some((c) => c.payment?.id) ? SubscriptionStatus.ACTIVE : SubscriptionStatus.PENDING;
  } else if (remote.status === 'paused' || refused || (revoked && !newest)) status = SubscriptionStatus.PAST_DUE;
  else status = SubscriptionStatus.ACTIVE;

  const known = cardDetails(sub);
  // Cobrança devolvida também conta: o anual nunca passa de 12 débitos por ano.
  const made = own.filter((c) => rightValue(c) && ['approved', 'refunded', 'charged_back'].includes(c.payment?.status ?? '')).length;
  const paidCount = Math.max(made, known.paidCount ?? 0);
  const firstPaidAt = known.firstPaidAt ?? (!newest ? undefined : sub.providerPaymentId ? new Date(when(valid[valid.length - 1])).toISOString() : now.toISOString());
  const { endDue: _endDue, ...kept } = known;
  const details: CardDetails = {
    ...kept,
    nextChargeAt: status === SubscriptionStatus.CANCELED || remote.status !== 'authorized' ? null : (remote.next_payment_date ?? null),
    paidCount,
    ...(firstPaidAt ? { firstPaidAt } : {}),
    refused,
    ...(known.endAfter && paidCount >= known.endAfter && status !== SubscriptionStatus.CANCELED ? { endDue: true } : {}),
  };

  const invalid = approved.length - valid.length;
  const problems = [
    ...(invalid ? [`${invalid} cobrança(s) da assinatura ${remote.id} com valor ou moeda diferente: não liberada(s)`] : []),
    ...(known.endAfter && paidCount > known.endAfter ? [`assinatura ${remote.id} cobrada depois do fim do anual: conferir estorno`] : []),
  ];
  return {
    patch: {
      status,
      currentPeriodEnd,
      canceledAt: status === SubscriptionStatus.CANCELED ? (sub.canceledAt ?? now) : null,
      // Com o cartão cadastrado não há mais nada a pagar pelo link.
      invoiceUrl: remote.status === 'pending' && status === SubscriptionStatus.PENDING ? sub.invoiceUrl : null,
      providerPaymentId: newestId ?? sub.providerPaymentId,
      note: JSON.stringify(details),
    },
    details,
    newPaymentId,
    refusedPaymentId: refused && lastCharge ? paymentId(lastCharge) : null,
    attention: problems.length ? problems.join('; ') : null,
  };
}
