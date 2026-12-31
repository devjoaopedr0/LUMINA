/**
 * Assinatura com o cartão digitado dentro da Lumina (Mercado Pago). Regras puras.
 *
 * O número do cartão, o código e o CPF vão do navegador direto para o Mercado
 * Pago, que devolve um código de uso único (token). Aqui só chegam o token, a
 * bandeira e os quatro últimos números, estes dois para mostrar na tela.
 *
 * Mensal: uma cobrança por mês até cancelar. Anual: um compromisso de 12
 * cobranças mensais; cancelar desliga a renovação do ano seguinte.
 */
import { BillingCycle, Subscription, SubscriptionSource, SubscriptionStatus } from '@prisma/client';

/** Marca, em `billingType`, a assinatura feita com o cartão dentro do app. */
export const CARD_BILLING_TYPE = 'CARD';
export const YEARLY_CHARGES = 12;
/** Arrependimento (CDC, art. 49). */
export const CARD_WITHDRAWAL_DAYS = 7;
const DAY_MS = 86_400_000;

/** Guardado em `note` (JSON) nas assinaturas recorrentes do Mercado Pago. */
export interface CardDetails {
  card?: { brand: string | null; last4: string | null };
  nextChargeAt?: string | null;
  /** Cobranças feitas, contando as devolvidas. */
  paidCount?: number;
  firstPaidAt?: string;
  /** A última tentativa foi recusada. */
  refused?: boolean;
  renewalOffAt?: string;
  /** Com a renovação desligada: a assinatura termina depois desta cobrança. */
  endAfter?: number;
  /** Já fez todas as cobranças e falta encerrar no Mercado Pago. */
  endDue?: boolean;
}

export const isCardSubscription = (sub: Pick<Subscription, 'source' | 'billingType'>) => sub.source === SubscriptionSource.MERCADO_PAGO && sub.billingType === CARD_BILLING_TYPE;

export function cardDetails(sub: Pick<Subscription, 'note'>): CardDetails {
  try {
    const parsed: unknown = JSON.parse(sub.note || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as CardDetails) : {};
  } catch {
    return {};
  }
}

/** Valor de cada cobrança do anual no cartão. */
export const yearlyChargeCents = (priceCents: number) => Math.ceil(priceCents / YEARLY_CHARGES);

/** Valor que cada cobrança precisa ter. No anual, `priceCents` é a soma das 12. */
export function chargeCentsOf(sub: Pick<Subscription, 'source' | 'billingType' | 'billingCycle' | 'priceCents'>): number | null {
  if (sub.priceCents === null) return null;
  return isCardSubscription(sub) && sub.billingCycle === BillingCycle.YEARLY ? yearlyChargeCents(sub.priceCents) : sub.priceCents;
}

/** Anual no cartão: cancelar não encerra as cobranças do ano em curso. */
export const isYearlyCommitment = (sub: Pick<Subscription, 'source' | 'billingType' | 'billingCycle'>) => isCardSubscription(sub) && sub.billingCycle === BillingCycle.YEARLY;

/** Em que cobrança o ano em curso termina (12, 24…). */
export const endOfYearCharge = (paidCount: number) => Math.max(1, Math.ceil(paidCount / YEARLY_CHARGES)) * YEARLY_CHARGES;

/** Até quando dá para desistir com reembolso integral; null quando já não dá. */
export function refundUntil(sub: Pick<Subscription, 'status' | 'note'>, now: Date): Date | null {
  if (sub.status !== SubscriptionStatus.ACTIVE && sub.status !== SubscriptionStatus.PAST_DUE) return null;
  const { firstPaidAt, paidCount } = cardDetails(sub);
  if (!firstPaidAt || paidCount !== 1) return null;
  const until = new Date(new Date(firstPaidAt).getTime() + CARD_WITHDRAWAL_DAYS * DAY_MS);
  return until >= now ? until : null;
}

/**
 * Chave que o navegador usa para falar com o Mercado Pago. O formato é conferido
 * porque o Access Token, que é secreto, começa igual: colado aqui por engano, ele
 * não pode sair na resposta da API.
 */
export function mercadoPagoPublicKeyFromEnv(env: Record<string, string | undefined> = process.env): string | null {
  const key = env.MERCADO_PAGO_PUBLIC_KEY?.trim();
  return key && /^(?:APP_USR|TEST)-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key) ? key : null;
}
