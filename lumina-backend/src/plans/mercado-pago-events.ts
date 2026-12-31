/** Regras puras do Mercado Pago: assinatura do aviso e conferência do pagamento. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { MercadoPagoPayment } from './mercado-pago.client';

export interface MercadoPagoNotification {
  id?: string | number;
  type?: string;
  action?: string;
  data?: { id?: string | number; payment_id?: string | number };
}

export interface MercadoPagoSignedRequest {
  signature: string | undefined;
  requestId: string | undefined;
  /** O `data.id` da URL do aviso (é ele que entra na assinatura). */
  dataId: string | undefined;
}

/**
 * `x-signature: ts=…,v1=…`, em que v1 é o HMAC-SHA256 de
 * `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` (par sem valor é omitido),
 * como no SDK oficial.
 */
export function mercadoPagoSignatureMatches({ signature, requestId, dataId }: MercadoPagoSignedRequest, secret: string | undefined): boolean {
  if (!signature || !secret) return false;
  const parts = new Map(signature.split(',').map((part) => {
    const at = part.indexOf('=');
    return [part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).trim()] as const;
  }));
  const ts = parts.get('ts');
  const hash = parts.get('v1');
  if (!ts || !/^\d+$/.test(ts) || !hash || !/^[0-9a-f]{64}$/i.test(hash)) return false;
  const manifest = `${dataId ? `id:${dataId};` : ''}${requestId ? `request-id:${requestId};` : ''}ts:${ts};`;
  const expected = createHmac('sha256', secret).update(manifest).digest();
  return timingSafeEqual(expected, Buffer.from(hash, 'hex'));
}

/** Pagamento que o aviso cita; null quando o assunto é outro. */
export function notifiedPaymentId(type: string | undefined, dataId: string | undefined, body: MercadoPagoNotification): string | null {
  const id = type === 'payment' ? dataId : type === 'topic_chargebacks_wh' ? body.data?.payment_id : null;
  return id !== null && id !== undefined && /^\d{1,30}$/.test(String(id)) ? String(id) : null;
}

/** Assinatura ou cobrança mensal que o aviso cita; null quando o assunto é outro. */
export function notifiedRecurring(type: string | undefined, dataId: string | undefined): { kind: 'preapproval' | 'charge'; id: string } | null {
  if (type === 'subscription_preapproval' && dataId && /^[0-9a-z]{8,64}$/i.test(dataId)) return { kind: 'preapproval', id: dataId };
  if (type === 'subscription_authorized_payment' && dataId && /^\d{1,30}$/.test(dataId)) return { kind: 'charge', id: dataId };
  return null;
}

/** Motivo para NÃO liberar um pagamento aprovado; null quando confere. */
export function paymentMismatch(payment: MercadoPagoPayment, priceCents: number | null): string | null {
  if (payment.currency_id !== 'BRL') return `moeda ${payment.currency_id ?? 'ausente'}`;
  const paid = Math.round(Number(payment.transaction_amount) * 100);
  if (priceCents === null || !Number.isFinite(paid) || paid < priceCents) return `valor ${payment.transaction_amount ?? 'ausente'} menor que o do plano`;
  return null;
}
