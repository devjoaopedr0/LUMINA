/**
 * Pix pago dentro da Lumina (Mercado Pago). Regras puras.
 *
 * É um pagamento único: libera 1 ou 12 meses e não renova sozinho. O código e a
 * imagem do QR ficam em `note` (JSON) só enquanto a cobrança está em aberto.
 */
import { BillingCycle, Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';

/** Marca, em `billingType`, o Pix em aberto. Depois de pago, vale o tipo informado pelo Mercado Pago. */
export const PIX_BILLING_TYPE = 'PIX';
export const PIX_VALID_MS = 24 * 3_600_000;

export interface PixDetails {
  paymentId: string;
  /** "Copia e cola". */
  code: string;
  /** Imagem do QR em PNG (base64), quando o Mercado Pago manda. */
  qr: string | null;
  expiresAt: string;
}

export const isPixCharge = (sub: Pick<Subscription, 'source' | 'billingType'>) => sub.source === SubscriptionSource.MERCADO_PAGO && sub.billingType === PIX_BILLING_TYPE;

export function pixDetails(sub: Pick<Subscription, 'source' | 'billingType' | 'note'>): PixDetails | null {
  if (!isPixCharge(sub)) return null;
  try {
    const { paymentId, code, qr, expiresAt } = JSON.parse(sub.note || '{}') as Partial<PixDetails>;
    return paymentId && code && expiresAt ? { paymentId, code, qr: qr ?? null, expiresAt } : null;
  } catch {
    return null;
  }
}

/** O mesmo pedido ainda serve: mesmo plano, mesmo preço e código dentro da validade. */
export function reusablePix(sub: Subscription, cycle: BillingCycle, priceCents: number, now: Date): boolean {
  const pix = sub.status === SubscriptionStatus.PENDING ? pixDetails(sub) : null;
  return !!pix && sub.billingCycle === cycle && sub.priceCents === priceCents && new Date(pix.expiresAt) > now;
}
