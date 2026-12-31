import { LinkPaymentPanel } from '@/components/LinkPaymentPanel';
import { CYCLE_LABEL, type SubscriptionView } from '@/lib/plans';

/** Pedido antigo por link, sem aviso de pagamento: não atrapalha a compra nova, mas quem já pagou ainda consegue avisar. */
export function StaleOrder({ billing, onSent }: { billing: SubscriptionView; onSent: () => void | Promise<void> }) {
  return (
    <details className="rounded-xl border border-surface-line bg-white p-4 text-sm text-graphite">
      <summary className="cursor-pointer text-graphite-500">Já pagou o plano {CYCLE_LABEL[billing.billingCycle].toLowerCase()} pelo link antigo? Avise aqui</summary>
      <LinkPaymentPanel billing={billing} onSent={onSent} />
    </details>
  );
}
