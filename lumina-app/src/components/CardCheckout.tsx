import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Crown, Loader2, QrCode, Wallet, type LucideIcon } from 'lucide-react';
import { CardFields, type CardFieldsHandle } from '@/components/CardFields';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, apiBillingCheckout, type BillingMe } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { addMonthsTo, formatDate, formatPrice, type BillingCycle, type SubscriptionView } from '@/lib/plans';

type Method = 'CARD' | 'PIX' | 'MERCADO_PAGO';

/** Finalização da compra: plano, datas, forma de pagamento (cartão, Pix ou conta do Mercado Pago) e total. */
export function CardCheckout({ me, cycle, onBack, onCreated }: { me: BillingMe; cycle: BillingCycle; onBack: () => void; onCreated: (subscription: SubscriptionView) => void | Promise<void> }) {
  const { user } = useAuth();
  const card = me.checkout.card!;
  const yearly = cycle === 'YEARLY';
  const heading = useRef<HTMLHeadingElement>(null);
  const fields = useRef<CardFieldsHandle>(null);
  const [method, setMethod] = useState<Method>('CARD');
  const [payerEmail, setPayerEmail] = useState(user?.email ?? '');
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { heading.current?.focus(); }, []);

  // Pix e, no anual, a página do Mercado Pago são um pagamento único, que não renova.
  const once = method === 'PIX' || (yearly && method === 'MERCADO_PAGO');
  const chargeCents = (yearly ? (once ? me.checkout.yearly?.priceCents : card.yearlyChargeCents) : me.checkout.monthly?.priceCents) ?? 0;
  const price = formatPrice(chargeCents);
  // Quem ainda tem Premium só começa a pagar quando ele acabar.
  const later = me.tier !== 'FREE' && !!me.accessUntil && new Date(me.accessUntil) > new Date();
  const start = later ? new Date(me.accessUntil as string) : new Date();
  const day = (months: number) => formatDate(addMonthsTo(start, months).toISOString());
  const when = later ? day(0) : 'Agora';
  const length = yearly ? 12 : 1;
  const steps = once
    ? [
        { when: 'Agora', what: `${price}, uma vez só` },
        ...(later ? [{ when: day(0), what: 'começa o novo período, quando o seu Premium atual acabar' }] : []),
        { when: day(length), what: 'o Premium termina e não renova sozinho' },
      ]
    : yearly
    ? [
        { when, what: `1ª de ${card.yearlyCharges} cobranças de ${price}` },
        { when: `A partir de ${day(1)}`, what: `${price} por mês, até completar ${card.yearlyCharges}` },
        { when: day(12), what: `renova por mais 12 meses, se você não desligar a renovação` },
      ]
    : [
        { when, what: price },
        { when: `A partir de ${day(1)}`, what: `${price} por mês, até você cancelar` },
      ];

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      if (method === 'PIX') {
        const { subscription } = await apiBillingCheckout(getAccessToken() ?? '', { cycle, billingType: 'PIX' });
        await onCreated(subscription);
        return;
      }
      if (method === 'MERCADO_PAGO') {
        const { subscription } = await apiBillingCheckout(getAccessToken() ?? '', { cycle, ...(yearly ? {} : { payerEmail: payerEmail.trim() }) });
        if (subscription.invoiceUrl) window.location.assign(subscription.invoiceUrl);
        else await onCreated(subscription);
        return;
      }
      const payload = await fields.current?.tokenize();
      if (!payload) return;
      const { subscription } = await apiBillingCheckout(getAccessToken() ?? '', { cycle, ...payload });
      await onCreated(subscription);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não recebemos a resposta do pagamento. Atualize a página e confira a situação antes de tentar de novo.');
    } finally {
      setSubmitting(false);
    }
  }

  const option = (value: Method, label: string, note: string, Icon: LucideIcon) => (
    <label className={`flex cursor-pointer items-start gap-3 p-4 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-graphite ${method === value ? 'bg-primary/5' : ''}`}>
      <input type="radio" name="method" value={value} checked={method === value} onChange={() => { setMethod(value); setError(''); }} className="mt-1 h-4 w-4 accent-primary-600" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="mt-0.5 block text-xs text-graphite-500">{note}</span>
      </span>
      <Icon aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-graphite-500" />
    </label>
  );

  return (
    <form onSubmit={(e) => void pay(e)} noValidate={method === 'CARD'} aria-label="Finalizar pagamento" className="mx-auto max-w-lg text-graphite">
      <div className="flex items-baseline justify-between gap-4 border-b border-surface-line pb-4">
        <h3 ref={heading} tabIndex={-1} className="text-xl font-bold outline-none">Finalizar pagamento</h3>
        <button type="button" onClick={onBack} disabled={submitting} className="shrink-0 text-sm text-graphite-500 underline">Alterar plano</button>
      </div>

      <section aria-label="Plano escolhido" className="border-b border-surface-line py-5">
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary/15"><Crown className="h-6 w-6 text-primary-700" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Premium {yearly ? 'anual' : 'mensal'}</p>
            <p className="text-sm text-graphite-500">1 conta de aluno</p>
          </div>
          <div className="text-right">
            <p className="font-semibold">{price}</p>
            <p className="text-sm text-graphite-500">{once ? (yearly ? 'por 12 meses' : 'por 1 mês') : 'por mês'}</p>
          </div>
        </div>
        <ol className="mt-5">
          {steps.map((step, index) => (
            <li key={step.when} className="relative pb-3 pl-6 text-sm last:pb-0">
              {index < steps.length - 1 ? <span aria-hidden className="absolute bottom-0 left-[4.5px] top-2 w-px bg-graphite-400" /> : null}
              <span aria-hidden className={`absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-graphite ${index ? 'bg-white' : 'bg-graphite'}`} />
              <strong>{step.when}:</strong> {step.what}
            </li>
          ))}
        </ol>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-graphite-500">
          {once ? <li>Quando o período acabar, você escolhe se quer pagar de novo.</li> : yearly ? <li>O anual é um compromisso de {card.yearlyCharges} cobranças: {formatPrice(chargeCents * card.yearlyCharges)} no total. Se você cancelar no meio do ano, elas continuam até a última e o plano só não renova.</li> : <li>Cancele quando quiser em "Meu plano". O que já foi pago vale até o fim do período.</li>}
          <li>Reembolso integral nos 7 primeiros dias.</li>
          <li><Link to="/termos" target="_blank" className="underline">Termos de Uso</Link></li>
        </ul>
      </section>

      <fieldset className="pt-5">
        <legend className="float-left mb-4 w-full text-lg font-bold">Forma de pagamento</legend>
        <div className="clear-both divide-y divide-surface-line overflow-hidden rounded-xl border border-surface-line">
          <div>
            {option('CARD', 'Cartão de crédito', yearly ? `${card.yearlyCharges} cobranças mensais automáticas` : 'Renova todo mês até você cancelar', CreditCard)}
            {method === 'CARD' ? <div className="p-4"><CardFields ref={fields} publicKey={card.publicKey} /></div> : null}
          </div>
          <div>
            {option('PIX', 'Pix', yearly ? `${formatPrice(me.checkout.yearly?.priceCents ?? null)} à vista por 12 meses` : 'Paga 1 mês, sem renovação automática', QrCode)}
          </div>
            <div>
              {option('MERCADO_PAGO', 'Conta do Mercado Pago', yearly ? 'À vista ou parcelado, na página deles' : 'Você entra na sua conta e escolhe como pagar lá', Wallet)}
              {method === 'MERCADO_PAGO' && !yearly ? (
                <label className="block p-4 text-sm font-semibold">
                  E-mail da conta do Mercado Pago
                  <Input className="mt-2 font-normal" type="email" autoComplete="email" required value={payerEmail} onChange={(e) => setPayerEmail(e.target.value)} />
                  <span className="mt-2 block text-xs font-normal text-graphite-500">Com outro e-mail, o Mercado Pago recusa o pagamento.</span>
                </label>
              ) : null}
            </div>
        </div>
      </fieldset>

      <section aria-label="Resumo" className="mt-6">
        <h4 className="text-lg font-bold">Resumo</h4>
        <dl className="mt-3 space-y-2 rounded-xl border border-surface-line p-4 text-sm">
          <div className="flex justify-between gap-4"><dt>Premium {yearly ? (once ? 'anual' : `anual, 1ª de ${card.yearlyCharges} cobranças`) : 'mensal'}</dt><dd>{price}</dd></div>
          <div className="flex justify-between gap-4 border-t border-surface-line pt-2 font-bold"><dt>{later && !once ? `Total em ${day(0)}` : 'Total agora'}</dt><dd>{price}</dd></div>
        </dl>
      </section>

      {yearly && !once ? (
        <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary-600" />
          <span>Entendi que são {card.yearlyCharges} cobranças de {price} e que cancelar só desliga a renovação do ano seguinte.</span>
        </label>
      ) : null}
      {error ? <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p> : null}
      <Button type="submit" className="mt-5 h-auto min-h-12 w-full whitespace-normal py-3" disabled={submitting || (yearly && !once && !accepted)}>
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {submitting ? 'Processando…' : method === 'PIX' ? 'Gerar código Pix' : method === 'MERCADO_PAGO' ? 'Ir para o Mercado Pago' : later ? 'Assinar' : `Pagar ${price} e assinar`}
      </Button>
    </form>
  );
}
