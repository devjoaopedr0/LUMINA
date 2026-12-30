import { useState, type FormEvent } from 'react';
import { Crown, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError, apiBillingCheckout, type BillingMe, type CheckoutBillingType } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { BILLING_TYPE_LABEL, CYCLE_LABEL, formatDate, formatPrice, installmentText, maskCpfCnpj, type BillingCycle, type SubscriptionView } from '@/lib/plans';

/**
 * Escolha do plano e criação da cobrança (perfil e cadastro). O pagamento em
 * si acontece na página do provedor. No Mercado Pago, ele pede o CPF, a forma
 * de pagamento e as parcelas lá, e devolve o aluno para a Lumina no fim.
 */
export function CheckoutForm({ me, onCreated, stacked = false }: { me: BillingMe; onCreated: (subscription: SubscriptionView) => void | Promise<void>; stacked?: boolean }) {
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [billingType, setBillingType] = useState<CheckoutBillingType>('UNDEFINED');
  const [cycle, setCycle] = useState<BillingCycle | null>(null);
  const [installments, setInstallments] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const offer = me.checkout;
  const mercadoPago = offer.provider === 'MERCADO_PAGO';
  // O anual é a oferta principal: vem selecionado quando está configurado.
  const selectedCycle: BillingCycle | null = cycle ?? offer.recommended ?? null;
  const maxInstallments = offer.yearly?.maxInstallments ?? 12;
  const selectedInstallments = installments ?? maxInstallments;
  const priceLabel =
    mercadoPago
      ? formatPrice((selectedCycle === 'YEARLY' ? offer.yearly?.priceCents : offer.monthly?.priceCents) ?? null)
      : selectedCycle === 'YEARLY' && offer.yearly
      ? installmentText(offer.yearly.priceCents, selectedInstallments)
      : offer.monthly
        ? `${formatPrice(offer.monthly.priceCents)}/mês`
        : '';

  async function subscribe(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const chosen = selectedCycle ?? 'YEARLY';
      const { subscription } = await apiBillingCheckout(
        getAccessToken() ?? '',
        mercadoPago ? { cycle: chosen } : chosen === 'YEARLY' ? { cpfCnpj, cycle: chosen, installments: selectedInstallments } : { cpfCnpj, cycle: chosen, billingType },
      );
      // Link fixo: o aluno fica aqui, porque precisa voltar para avisar que pagou.
      if (subscription.source === 'MERCADO_PAGO' && subscription.invoiceUrl && !subscription.link) {
        // Mesma aba: o Mercado Pago traz de volta para /app/plano (ou para o cadastro).
        window.location.assign(subscription.invoiceUrl);
        return;
      }
      await onCreated(subscription);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível criar a assinatura.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void subscribe(e)} className="space-y-5">
      <fieldset>
        <legend className="text-sm font-semibold">Escolha o plano</legend>
        <div className={`mt-4 grid gap-4 ${stacked ? '' : 'sm:grid-cols-2'}`}>
          {offer.yearly ? (
            <label
              className={`relative cursor-pointer rounded-2xl border-2 p-5 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-graphite ${selectedCycle === 'YEARLY' ? 'border-primary bg-primary/5' : 'border-surface-line bg-white'}`}
            >
              <input type="radio" name="cycle" value="YEARLY" className="sr-only" checked={selectedCycle === 'YEARLY'} onChange={() => setCycle('YEARLY')} />
              <span className="absolute -top-3 left-4 rounded-full bg-primary px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-graphite">
                Mais escolhido
              </span>
              <span className="block text-lg font-bold">Anual</span>
              <span className="mt-1 block text-2xl font-bold">
                {mercadoPago ? formatPrice(offer.yearly.priceCents) : `${offer.yearly.maxInstallments}x de ${formatPrice(offer.yearly.installmentCents)}`}
              </span>
              <span className="mt-1 block text-sm text-graphite-500">
                {mercadoPago
                  ? `12 meses de Premium${offer.yearly.maxInstallments > 1 ? `, em até ${offer.yearly.maxInstallments}x no cartão` : ''}`
                  : `${formatPrice(offer.yearly.priceCents)} por 12 meses, no cartão`}
              </span>
              {offer.yearly.savingsCents ? (
                <span className="mt-3 inline-flex rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
                  Economize {formatPrice(offer.yearly.savingsCents)} ({offer.yearly.savingsPercent}%) em relação ao mensal
                </span>
              ) : null}
            </label>
          ) : null}
          {offer.monthly ? (
            <label
              className={`cursor-pointer rounded-2xl border-2 p-5 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-graphite ${selectedCycle === 'MONTHLY' ? 'border-primary bg-primary/5' : 'border-surface-line bg-white'}`}
            >
              <input type="radio" name="cycle" value="MONTHLY" className="sr-only" checked={selectedCycle === 'MONTHLY'} onChange={() => setCycle('MONTHLY')} />
              <span className="block text-lg font-bold">Mensal</span>
              <span className="mt-1 block text-2xl font-bold">{formatPrice(offer.monthly.priceCents)}{mercadoPago ? '' : '/mês'}</span>
              <span className="mt-1 block text-sm text-graphite-500">{mercadoPago ? '1 mês de Premium, sem renovação automática' : 'Renova todo mês; cancele quando quiser'}</span>
            </label>
          ) : null}
        </div>
      </fieldset>

      {mercadoPago ? null : <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold">
          CPF ou CNPJ de quem paga
          <Input
            className="mt-2"
            inputMode="numeric"
            autoComplete="off"
            value={cpfCnpj}
            onChange={(e) => setCpfCnpj(maskCpfCnpj(e.target.value))}
            placeholder="000.000.000-00"
            required
          />
        </label>
        {selectedCycle === 'YEARLY' && offer.yearly ? (
          <label className="block text-sm font-semibold">
            Parcelas no cartão
            <select
              className="mt-2 h-12 w-full rounded-xl border border-surface-line bg-white px-4 text-sm"
              value={selectedInstallments}
              onChange={(e) => setInstallments(Number(e.target.value))}
            >
              {Array.from({ length: maxInstallments }, (_, i) => maxInstallments - i).map((n) => (
                <option key={n} value={n}>
                  {installmentText(offer.yearly!.priceCents, n)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block text-sm font-semibold">
            Forma de pagamento
            <select
              className="mt-2 h-12 w-full rounded-xl border border-surface-line bg-white px-4 text-sm"
              value={billingType}
              onChange={(e) => setBillingType(e.target.value as CheckoutBillingType)}
            >
              {(Object.keys(BILLING_TYPE_LABEL) as CheckoutBillingType[]).map((type) => (
                <option key={type} value={type}>
                  {BILLING_TYPE_LABEL[type]}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>}

      {error ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>
      ) : null}

      <Button type="submit" className={stacked ? 'h-auto min-h-12 w-full whitespace-normal py-3' : undefined} disabled={submitting || !selectedCycle}>
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />}
        {me.renewal?.canRenew ? 'Renovar' : 'Assinar'} {selectedCycle ? CYCLE_LABEL[selectedCycle].toLowerCase() : ''}: {priceLabel}
      </Button>
      <p className="flex items-start gap-2 text-xs text-graphite-500">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          {mercadoPago ? (
            <>
              Você paga na página do Mercado Pago, onde escolhe a forma de pagamento e vê o valor das parcelas, com os juros, se houver. A Lumina não recebe os dados do seu cartão nem o seu CPF.
              O plano não renova sozinho e pode ser cancelado com reembolso integral em até 7 dias.
              {me.tier !== 'FREE' && me.accessUntil ? ` Como você já tem Premium, o novo período começa a contar em ${formatDate(me.accessUntil)}.` : ''}
            </>
          ) : (
            <>
          O CPF/CNPJ vai direto para o Asaas, que emite a cobrança; a Lumina não o guarda.
          {selectedCycle === 'YEARLY'
            ? ' O anual é pago no cartão, não renova sozinho e pode ser cancelado com reembolso integral em até 7 dias.'
            : ' O mensal renova todo mês até você cancelar.'}
          {me.tier !== 'FREE' && me.accessUntil ? ` Como você já tem Premium, a primeira cobrança vence em ${formatDate(me.accessUntil)}.` : ''}
            </>
          )}
        </span>
      </p>
    </form>
  );
}
