import { useState, type FormEvent } from 'react';
import { Clock3, ExternalLink, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ApiError, apiBillingClaimLink } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { linkInReview, type SubscriptionView } from '@/lib/plans';

/**
 * Pagamento por link fixo do Mercado Pago (perfil e cadastro). O link não diz
 * quem pagou: o aluno paga, avisa aqui, e a equipe confere antes de liberar.
 */
export function LinkPaymentPanel({ billing, onSent }: { billing: SubscriptionView; onSent: () => void | Promise<void> }) {
  const [payerName, setPayerName] = useState('');
  const [operation, setOperation] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  if (linkInReview(billing)) {
    return (
      <p role="status" className="mt-5 flex items-start gap-2 rounded-xl bg-primary/10 p-4 text-sm text-graphite">
        <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />
        <span>Recebemos seu aviso de pagamento. A equipe da Lumina vai conferir e liberar o Premium. Você pode fechar esta página e voltar depois.</span>
      </p>
    );
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError('');
    try {
      await apiBillingClaimLink(getAccessToken() ?? '', { payerName: payerName.trim(), ...(operation ? { operation } : {}) });
      await onSent();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível enviar. Tente de novo.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mt-5 space-y-5 text-sm text-graphite">
      {billing.link?.rejectedAt ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">
          Não encontramos esse pagamento no Mercado Pago. Confira os dados e envie de novo. Se ainda não pagou, use o link abaixo.
        </p>
      ) : null}
      <div>
        <p className="font-semibold">1. Pague no Mercado Pago</p>
        {billing.invoiceUrl ? (
          <a href={billing.invoiceUrl} target="_blank" rel="noopener noreferrer" className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-6 font-semibold text-graphite">
            Ir para o pagamento <ExternalLink className="h-4 w-4" />
          </a>
        ) : null}
      </div>
      <form onSubmit={(e) => void send(e)} className="space-y-3">
        <p className="font-semibold">2. Volte aqui e avise que pagou</p>
        <label className="block">
          Nome de quem pagou
          <Input className="mt-2" value={payerName} onChange={(e) => setPayerName(e.target.value)} minLength={3} maxLength={120} autoComplete="off" required />
        </label>
        <label className="block">
          Número da operação <span className="text-graphite-500">(se tiver, no comprovante do Mercado Pago)</span>
          <Input className="mt-2" value={operation} onChange={(e) => setOperation(e.target.value.replace(/\D/g, ''))} inputMode="numeric" pattern="\d{6,20}" maxLength={20} title="Só números, de 6 a 20" autoComplete="off" />
        </label>
        {error ? <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</p> : null}
        <Button type="submit" variant="outline" className="w-full" disabled={sending}>
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Já paguei, enviar para conferência
        </Button>
        <p className="text-xs text-graphite-500">O Premium é liberado depois que a equipe confere o pagamento.</p>
      </form>
    </div>
  );
}
