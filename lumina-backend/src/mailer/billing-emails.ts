import { BillingCycle, SubscriptionStatus } from '@prisma/client';
import { AsaasWebhookPayload } from '../plans/asaas-events';
import { EmailKind } from './email-catalog';

interface SubscriptionBefore {
  id: string;
  status: SubscriptionStatus;
  billingCycle: BillingCycle;
}

export interface BillingEmail {
  kind: EmailKind;
  dedupeKey: string;
  refs: Record<string, string>;
}

const PAID = new Set(['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_RECEIVED_IN_CASH']);
/** O cartão foi recusado. Não muda a assinatura; só avisa o aluno. */
const REFUSED = new Set(['PAYMENT_CREDIT_CARD_CAPTURE_REFUSED', 'PAYMENT_REPROVED_BY_RISK_ANALYSIS']);
const ENDED = new Set(['SUBSCRIPTION_DELETED', 'SUBSCRIPTION_INACTIVATED']);

/**
 * Qual e-mail um evento do Asaas gera. Função pura, separada da regra
 * financeira (asaas-events.ts). `before` é a assinatura ANTES do evento;
 * `changed` diz se o evento mudou a assinatura.
 *
 * O Asaas manda CONFIRMED e depois RECEIVED para a mesma cobrança: a chave é
 * a cobrança, então sai um e-mail só. No anual parcelado, cada parcela gera
 * eventos: só a primeira avisa, e depois só a que regulariza um atraso.
 */
export function billingEmailFor(before: SubscriptionBefore, payload: AsaasWebhookPayload, changed: boolean): BillingEmail | null {
  const paymentId = payload.payment?.id;
  const refs: Record<string, string> = { subscriptionId: before.id, ...(paymentId ? { paymentId } : {}) };

  if (PAID.has(payload.event)) {
    if (!paymentId || !changed) return null;
    if (before.billingCycle === BillingCycle.YEARLY) {
      const recovered = before.status === SubscriptionStatus.PAST_DUE;
      return { kind: 'payment_confirmed', dedupeKey: recovered ? `payment:${paymentId}` : `payment:yearly:${before.id}`, refs };
    }
    const renewal = before.status === SubscriptionStatus.ACTIVE || before.status === SubscriptionStatus.PAST_DUE;
    return { kind: renewal ? 'subscription_renewed' : 'payment_confirmed', dedupeKey: `payment:${paymentId}`, refs };
  }
  if (REFUSED.has(payload.event)) return paymentId ? { kind: 'payment_refused', dedupeKey: `refused:${paymentId}`, refs } : null;
  if (payload.event === 'PAYMENT_OVERDUE') return paymentId && changed ? { kind: 'payment_failed', dedupeKey: `overdue:${paymentId}`, refs } : null;
  if (payload.event === 'PAYMENT_REFUNDED') return { kind: 'payment_refunded', dedupeKey: `refund:${before.id}`, refs };
  if (ENDED.has(payload.event)) return changed ? { kind: 'subscription_cancelled', dedupeKey: `cancelled:${before.id}`, refs } : null;
  return null;
}
