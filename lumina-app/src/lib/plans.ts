/**
 * Tipos e formatação da página "Meu plano". Sem dependências de runtime do
 * app, para poder ser testado direto no Node (test/planos.check.ts).
 */

export type PlanTier = 'FREE' | 'PREMIUM' | 'INSTITUTIONAL';
export type PlanFeature = 'ESSAY_CORRECTION' | 'SIMULATION' | 'LUMINIA_MESSAGE' | 'FLASHCARD_AI';
export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'PAST_DUE' | 'CANCELED';
export type SubscriptionSource = 'ASAAS' | 'MERCADO_PAGO' | 'FOUNDER' | 'MANUAL';
/** Quem recebe a cobrança. */
export type PaymentProvider = 'ASAAS' | 'MERCADO_PAGO';
export type EntitlementSource = SubscriptionSource | 'STAFF' | 'INSTITUTION' | 'NONE';
export type CheckoutBillingType = 'PIX' | 'BOLETO' | 'CREDIT_CARD' | 'UNDEFINED';
export type BillingCycle = 'YEARLY' | 'MONTHLY';

export interface UsageSnapshot {
  feature: PlanFeature;
  window: 'day' | 'month';
  limit: number | null;
  used: number;
  remaining: number | null;
  period: string;
  resetsAt: string;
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
  /** Assinatura que renova sozinha até o aluno cancelar. */
  recurring?: boolean;
  /** Cobrança automática do Mercado Pago (ausente em respostas antigas da API). */
  autopay?: {
    inApp: boolean;
    card: { brand: string | null; last4: string | null } | null;
    chargeCents: number | null;
    nextChargeAt: string | null;
    paidCount: number;
    totalCharges: number | null;
    refused: boolean;
    renewalOff: boolean;
    refundUntil: string | null;
  } | null;
  /** Só no Pix em aberto. */
  pix?: { code: string; qr: string | null; expiresAt: string } | null;
  /** Só no pagamento por link fixo, conferido pela equipe. */
  link?: { claimedAt: string | null; rejectedAt: string | null; refundRequestedAt: string | null } | null;
}

/** O aluno avisou que pagou pelo link e a equipe ainda não conferiu. */
export const linkInReview = (billing: SubscriptionView): boolean => billing.status === 'PENDING' && !!billing.link?.claimedAt && !billing.link.rejectedAt;

/** Pix gerado e ainda dentro da validade. */
export const pixOpen = (billing: SubscriptionView, now: Date = new Date()): boolean => billing.status === 'PENDING' && !!billing.pix && new Date(billing.pix.expiresAt) > now;

/** Pedido que não deve atrapalhar uma compra nova: link antigo sem aviso de pagamento ou Pix vencido. */
export const isStaleOrder = (me: BillingMe, now: Date = new Date()): boolean => {
  const billing = me.billing;
  if (!me.checkout.card || billing?.status !== 'PENDING') return false;
  if (billing.link) return !linkInReview(billing) && !billing.link.rejectedAt;
  return billing.billingType === 'PIX' && !pixOpen(billing, now);
};

/** O aluno pode escolher um plano agora. */
export function canCheckout(me: BillingMe): boolean {
  const billing = me.billing;
  if (!me.isStudent || !me.checkout.available) return false;
  if (!billing || billing.status === 'CANCELED') return true;
  if (billing.status !== 'PENDING') return !!me.renewal?.canRenew;
  // Cartão já cadastrado ou pagamento em conferência: esperar, para não pagar duas vezes.
  return !linkInReview(billing) && !(billing.autopay && !billing.invoiceUrl);
}

export interface FounderCampaign {
  open: boolean;
  slots: number;
  taken: number;
  remaining: number;
  grantMonths: number;
  endsAt: string;
}

export interface CheckoutOffer {
  /** Provedor das cobranças novas (ausente em respostas antigas da API: Asaas). */
  provider?: PaymentProvider;
  available: boolean;
  monthly: { priceCents: number; recurring?: boolean } | null;
  yearly: { priceCents: number; maxInstallments: number; installmentCents: number; savingsCents: number | null; savingsPercent: number | null } | null;
  recommended: BillingCycle | null;
  /** Presente quando o cartão é digitado no app. */
  card?: { publicKey: string; yearlyChargeCents: number | null; yearlyCharges: number } | null;
}

export interface BillingMe {
  tier: PlanTier;
  tierLabel: string;
  source: EntitlementSource;
  accessUntil: string | null;
  isStudent: boolean;
  access: SubscriptionView | null;
  billing: SubscriptionView | null;
  usage: UsageSnapshot[];
  checkout: CheckoutOffer;
  renewal: { canRenew: boolean; endsAt: string | null } | null;
  founderCampaign: FounderCampaign;
}

export const FEATURE_LABEL: Record<PlanFeature, string> = {
  ESSAY_CORRECTION: 'Correções de redação por IA',
  SIMULATION: 'Simulados',
  LUMINIA_MESSAGE: 'Mensagens para a LuminIA',
  FLASHCARD_AI: 'Flashcards gerados por IA',
};

/** Tabela de comparação (espelha plan-limits.ts do backend). */
export const PLAN_COMPARISON: { key: string; label: string; free: string; premium: string }[] = [
  { key: 'ESSAY_CORRECTION', label: FEATURE_LABEL.ESSAY_CORRECTION, free: '2 por mês', premium: '8 por mês' },
  { key: 'SIMULATION', label: FEATURE_LABEL.SIMULATION, free: '2 por mês', premium: 'Ilimitados' },
  { key: 'LUMINIA_MESSAGE', label: FEATURE_LABEL.LUMINIA_MESSAGE, free: '10 por dia', premium: '100 por dia' },
  { key: 'FLASHCARD_AI', label: FEATURE_LABEL.FLASHCARD_AI, free: 'Não incluso', premium: '20 gerações por mês' },
  { key: 'REPERTOIRES', label: 'Caderno de Repertórios', free: 'Até 20 repertórios e 2 coleções', premium: 'Ilimitado, com coleções' },
  { key: 'FORMULAS', label: 'Caderno de Fórmulas', free: 'Até 20 fórmulas e 2 coleções', premium: 'Ilimitado, com coleções' },
];

export const BILLING_TYPE_LABEL: Record<CheckoutBillingType, string> = {
  PIX: 'PIX',
  BOLETO: 'Boleto',
  CREDIT_CARD: 'Cartão de crédito',
  UNDEFINED: 'Escolher na hora de pagar',
};

export function formatPrice(cents: number | null): string {
  if (cents === null) return '';
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Mesmo dia, `months` depois; em mês mais curto, o último dia dele. */
export function addMonthsTo(date: Date, months: number): Date {
  const result = new Date(date);
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  result.setDate(Math.min(date.getDate(), new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()));
  return result;
}

const CARD_BRAND: Record<string, string> = { visa: 'Visa', master: 'Mastercard', elo: 'Elo', amex: 'American Express', hipercard: 'Hipercard' };

/** "Visa final 4242". */
export function cardText(card: { brand: string | null; last4: string | null } | null | undefined): string {
  if (!card?.last4) return '';
  return `${CARD_BRAND[card.brand ?? ''] ?? 'Cartão'} final ${card.last4}`;
}

export const CYCLE_LABEL: Record<BillingCycle, string> = { YEARLY: 'Anual', MONTHLY: 'Mensal' };

export function formatDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** "3 de 10 hoje", "1 de 2 neste mês", "5 neste mês (sem limite)", "Não incluso". */
export function usageText(usage: UsageSnapshot): string {
  const when = usage.window === 'day' ? 'hoje' : 'neste mês';
  if (usage.limit === null) return `${usage.used} ${when} (sem limite)`;
  if (usage.limit === 0) return 'Não incluso no seu plano';
  return `${usage.used} de ${usage.limit} ${when}`;
}

export const providerLabel = (source: string | undefined): string => (source === 'MERCADO_PAGO' ? 'Mercado Pago' : 'Asaas');

/** Preço da cobrança. No Mercado Pago as parcelas são escolhidas na página dele, às vezes com juros. */
export function chargeText(billing: Pick<SubscriptionView, 'source' | 'billingCycle' | 'priceCents' | 'installmentCount' | 'recurring' | 'autopay'>): string {
  if (billing.priceCents === null) return '';
  if (billing.autopay?.totalCharges && billing.autopay.chargeCents) return `12 cobranças de ${formatPrice(billing.autopay.chargeCents)} por ano (${formatPrice(billing.priceCents)})`;
  const yearly = billing.billingCycle === 'YEARLY';
  if (billing.source === 'MERCADO_PAGO' && !billing.recurring) return `${formatPrice(billing.priceCents)} por ${yearly ? '12 meses' : '1 mês'}`;
  return yearly ? installmentText(billing.priceCents, billing.installmentCount ?? 1) : `${formatPrice(billing.priceCents)} por mês`;
}

/** Fração usada, de 0 a 1 (0 quando não há limite). */
export function usageRatio(usage: UsageSnapshot): number {
  if (!usage.limit) return 0;
  return Math.min(1, usage.used / usage.limit);
}

/** Frase curta sobre de onde vem o plano atual. */
export function planOriginText(me: Pick<BillingMe, 'tier' | 'source' | 'accessUntil' | 'access'>): string {
  const until = me.accessUntil ? ` até ${formatDate(me.accessUntil)}` : '';
  switch (me.source) {
    case 'FOUNDER':
      return `Você é fundador${me.access?.founderNumber ? ` nº ${me.access.founderNumber}` : ''} da Lumina: Premium sem cobrança${until}.`;
    case 'MANUAL':
      return `Premium liberado pela equipe da Lumina${until || ' sem prazo'}.`;
    case 'ASAAS':
      return me.access?.status === 'CANCELED' ? `Assinatura cancelada: o Premium continua${until}.` : `Assinatura Premium ativa${until}.`;
    case 'MERCADO_PAGO':
      if (me.access?.autopay?.totalCharges && me.access.status !== 'CANCELED') return me.access.autopay.renewalOff ? 'Premium ativo no plano anual, sem renovação para o próximo ano.' : 'Premium ativo no plano anual.';
      if (me.access?.recurring) return me.access.status === 'CANCELED' ? `Assinatura cancelada: o Premium continua${until}.` : 'Premium ativo, com renovação mensal.';
      return `Premium ativo${until}. Ele não renova sozinho.`;
    case 'INSTITUTION':
      return `Plano institucional da sua escola${until}.`;
    case 'STAFF':
      return 'Contas de equipe usam os recursos sem cobrança.';
    default:
      return 'Você está no plano Gratuito.';
  }
}

/** "12x de R$ 24,92 (R$ 299,00 no ano)". */
export function installmentText(totalCents: number, installments: number): string {
  if (installments <= 1) return `${formatPrice(totalCents)} à vista`;
  return `${installments}x de ${formatPrice(Math.ceil(totalCents / installments))} (${formatPrice(totalCents)} no ano)`;
}

/** Assinatura com o cartão cadastrado no app. */
function cardStatusText(billing: SubscriptionView, autopay: NonNullable<SubscriptionView['autopay']>, now: Date): string {
  const end = billing.currentPeriodEnd;
  const valid = !!end && new Date(end) > now;
  const yearly = billing.billingCycle === 'YEARLY';
  const plan = yearly ? 'Plano anual' : 'Plano mensal';
  switch (billing.status) {
    case 'PENDING':
      return autopay.refused ? `${plan}: a primeira cobrança não foi aprovada.` : `${plan} contratado. O Premium é liberado assim que o Mercado Pago aprovar a primeira cobrança.`;
    case 'ACTIVE':
      if (!end) return `${plan} contratado. A primeira cobrança sai quando o seu Premium atual acabar.`;
      if (!yearly) return `Plano mensal ativo, pago até ${formatDate(end)}. Ele renova todo mês até você cancelar.`;
      return autopay.renewalOff
        ? `Plano anual ativo, com a renovação desligada. Ele termina depois da última das ${autopay.totalCharges} cobranças.`
        : `Plano anual ativo, pago até ${formatDate(end)}. Ele renova por mais um ano se você não desligar a renovação.`;
    case 'PAST_DUE':
      return `A última cobrança não foi aprovada.${valid ? ` O Premium continua até ${formatDate(end)}.` : ' O Premium volta quando ela for paga.'}`;
    case 'CANCELED':
      return `${plan} ${yearly ? 'encerrado' : 'cancelado'}: não há novas cobranças.${valid ? ` O que já foi pago vale até ${formatDate(end)}.` : ''}`;
  }
}

/** Situação da cobrança, quando existe. */
export function billingStatusText(billing: SubscriptionView, now: Date = new Date()): string {
  if (billing.autopay?.inApp) return cardStatusText(billing, billing.autopay, now);
  if (billing.source === 'MERCADO_PAGO' && billing.recurring) {
    const end = billing.currentPeriodEnd;
    const over = !!end && new Date(end) <= now;
    switch (billing.status) {
      case 'PENDING':
        return billing.invoiceUrl
          ? 'Plano mensal aguardando o cadastro do cartão no Mercado Pago. O Premium é liberado depois da primeira cobrança.'
          : 'Cartão cadastrado. O Premium é liberado assim que o Mercado Pago aprovar a primeira cobrança.';
      case 'ACTIVE':
        return end ? `Plano mensal ativo, pago até ${formatDate(end)}. Ele renova todo mês até você cancelar.` : 'Plano mensal contratado. A primeira cobrança sai quando o seu Premium atual acabar.';
      case 'PAST_DUE':
        return `A última cobrança não foi aprovada.${end && !over ? ` O Premium continua até ${formatDate(end)}.` : ''} Troque o cartão na sua conta do Mercado Pago ou cancele aqui e assine de novo.`;
      case 'CANCELED':
        return `Plano mensal cancelado: não há novas cobranças.${end && !over ? ` O que já foi pago vale até ${formatDate(end)}.` : ''}`;
    }
  }
  if (billing.source === 'MERCADO_PAGO') {
    const plan = billing.billingCycle === 'YEARLY' ? 'Plano anual' : 'Plano mensal';
    if (billing.status === 'PENDING' && billing.link) return linkInReview(billing) ? `${plan}: pagamento em conferência.` : `${plan} aguardando o pagamento.`;
    if (billing.link?.refundRequestedAt && billing.status === 'ACTIVE') return `${plan}: reembolso pedido. O Premium acaba quando o valor for devolvido.`;
    if (billing.status === 'PENDING') return `${plan} aguardando o pagamento. Assim que o Mercado Pago confirmar, o Premium é liberado aqui.`;
    if (billing.status === 'CANCELED') return `${plan} cancelado.`;
    const ended = !!billing.currentPeriodEnd && new Date(billing.currentPeriodEnd) <= now;
    return ended ? `${plan} terminou em ${formatDate(billing.currentPeriodEnd)}.` : `${plan} ativo até ${formatDate(billing.currentPeriodEnd)}. Ele não renova sozinho: avisamos quando estiver perto do fim.`;
  }
  if (billing.billingCycle === 'YEARLY') {
    switch (billing.status) {
      case 'PENDING':
        return billing.invoiceUrl ? 'Plano anual aguardando o pagamento no cartão.' : 'Plano anual criado. O link de pagamento aparece aqui em instantes.';
      case 'ACTIVE':
        return `Plano anual ativo${billing.currentPeriodEnd ? ` até ${formatDate(billing.currentPeriodEnd)}` : ''}. Ele não renova sozinho: avisamos quando estiver perto do fim.`;
      case 'PAST_DUE':
        return 'Há uma parcela do plano anual em atraso. Regularize para não perder o Premium.';
      case 'CANCELED':
        return 'Plano anual cancelado.';
    }
  }
  switch (billing.status) {
    case 'PENDING':
      return billing.invoiceUrl ? 'Aguardando o pagamento da primeira cobrança.' : 'Assinatura criada. O link da cobrança aparece aqui em instantes.';
    case 'ACTIVE':
      return `Renovação mensal${billing.currentPeriodEnd ? `; pago até ${formatDate(billing.currentPeriodEnd)}` : ''}.`;
    case 'PAST_DUE':
      return 'Há uma cobrança vencida. Pague para não perder o Premium.';
    case 'CANCELED':
      return `Cancelada${billing.currentPeriodEnd ? `; o acesso pago vale até ${formatDate(billing.currentPeriodEnd)}` : ''}.`;
  }
}

/** Máscara de CPF/CNPJ enquanto o aluno digita. */
export function maskCpfCnpj(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 14);
  if (digits.length <= 11) {
    return digits.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

/** Dígitos verificadores de CPF (11) ou CNPJ (14). */
export function isValidCpfCnpj(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if ((digits.length !== 11 && digits.length !== 14) || /^(\d)\1+$/.test(digits)) return false;
  const cpf = digits.length === 11;
  const check = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(digits[i]) * (cpf ? length + 1 - i : ((length - 1 - i) % 8) + 2);
    const rest = (sum * (cpf ? 10 : 1)) % 11;
    return cpf ? rest % 10 : rest < 2 ? 0 : 11 - rest;
  };
  return check(digits.length - 2) === Number(digits.at(-2)) && check(digits.length - 1) === Number(digits.at(-1));
}
