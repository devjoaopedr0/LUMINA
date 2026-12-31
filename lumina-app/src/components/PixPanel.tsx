import { useState } from 'react';
import { Check, Copy, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { formatPrice, type SubscriptionView } from '@/lib/plans';

const time = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Pix em aberto: QR, código para copiar e validade. Quem mostra este quadro consulta o pagamento. */
export function PixPanel({ billing }: { billing: SubscriptionView }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const pix = billing.pix;
  if (!pix) return null;

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  }

  return (
    <section aria-label="Pagamento por Pix" className="mt-5 rounded-xl border border-surface-line p-5 text-center text-graphite">
      <p className="text-sm">Pague <strong>{formatPrice(billing.priceCents)}</strong> pelo aplicativo do seu banco.</p>
      {/* Fundo sempre branco: no tema escuro, muitos bancos não leem o QR. */}
      {pix.qr ? <img src={`data:image/png;base64,${pix.qr}`} alt="QR Code do Pix" className="mx-auto mt-4 h-52 w-52 rounded-lg p-2" style={{ backgroundColor: '#fff' }} /> : null}
      <label className="mt-4 block text-left text-sm font-semibold">
        Pix copia e cola
        <input readOnly value={pix.code} onFocus={(e) => e.target.select()} className="mt-2 h-12 w-full truncate rounded-xl border border-surface-line bg-white px-4 font-mono text-xs font-normal" />
      </label>
      <Button type="button" className="mt-3 w-full" onClick={() => void copy(pix.code)}>
        {copied === 'yes' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied === 'yes' ? 'Código copiado' : 'Copiar código'}
      </Button>
      {copied === 'failed' ? <p role="alert" className="mt-2 text-xs text-red-700">Não foi possível copiar. Selecione o código acima e copie.</p> : null}
      <p role="status" className="mt-4 flex items-center justify-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Aguardando o pagamento…</p>
      <p className="mt-2 text-xs text-graphite-500">O Premium é liberado sozinho quando o pagamento for confirmado. O código vale até {time(pix.expiresAt)}.</p>
    </section>
  );
}
