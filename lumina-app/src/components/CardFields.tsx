import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import type { CardPayload } from '@/lib/api';
import { deviceId, loadMercadoPago, type MercadoPagoSdk, type SecureField, type SecureFieldName } from '@/lib/mercado-pago-sdk';
import { isValidCpfCnpj, maskCpfCnpj } from '@/lib/plans';

export interface CardFieldsHandle {
  /** Troca o cartão digitado pelo código de uso único. Null: faltou corrigir algo na tela. */
  tokenize(): Promise<CardPayload | null>;
}

const FIELD_ERROR: Record<SecureFieldName, string> = {
  cardNumber: 'Confira o número do cartão.',
  expirationDate: 'Confira a validade.',
  securityCode: 'Confira o código de segurança.',
};
const FIELD_NAMES = Object.keys(FIELD_ERROR) as SecureFieldName[];
const isField = (name: string): name is SecureFieldName => name in FIELD_ERROR;

/** Campos do cartão. Número, validade e código são quadros do Mercado Pago. */
export const CardFields = forwardRef<CardFieldsHandle, { publicKey: string }>(function CardFields({ publicKey }, ref) {
  const prefix = `mp-${useId().replace(/[^\w-]/g, '')}`;
  const sdk = useRef<MercadoPagoSdk | null>(null);
  const bin = useRef<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [focused, setFocused] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<SecureFieldName | 'name' | 'document' | 'form', string>>>({});
  const [name, setName] = useState('');
  const [document_, setDocument] = useState('');

  useEffect(() => {
    let gone = false;
    const mounted: SecureField[] = [];
    void (async () => {
      try {
        const mp = await loadMercadoPago(publicKey);
        const box = document.getElementById(`${prefix}-cardNumber`);
        if (gone || !box) return;
        // Dentro do quadro o nosso CSS não vale: as cores do tema vão junto.
        const theme = getComputedStyle(document.documentElement);
        // O tamanho do texto do app muda com a tela e com a preferência do aluno; o quadro acompanha.
        const style = { fontSize: `${Math.round(parseFloat(getComputedStyle(box).fontSize))}px`, height: `${Math.round(box.clientHeight)}px`, color: theme.getPropertyValue('--color-graphite').trim(), placeholderColor: theme.getPropertyValue('--color-graphite-400').trim() };
        const placeholders: Record<SecureFieldName, string> = { cardNumber: '0000 0000 0000 0000', expirationDate: 'MM/AA', securityCode: 'CVV' };
        for (const field of FIELD_NAMES) {
          const one = mp.fields.create(field, { placeholder: placeholders[field], style });
          one.mount(`${prefix}-${field}`);
          one.on('focus', () => setFocused(field));
          one.on('blur', () => setFocused((current) => (current === field ? null : current)));
          one.on('validityChange', ({ errorMessages }) => setErrors((current) => ({ ...current, [field]: errorMessages?.length ? FIELD_ERROR[field] : undefined })));
          if (field === 'cardNumber') one.on('binChange', (data) => { bin.current = data.bin ?? null; });
          mounted.push(one);
        }
        sdk.current = mp;
        setState('ready');
      } catch {
        if (!gone) setState('failed');
      }
    })();
    return () => {
      gone = true;
      sdk.current = null;
      for (const field of mounted) {
        try { field.unmount(); } catch { /* o quadro já saiu da tela */ }
      }
    };
  }, [publicKey, prefix, attempt]);

  const tokenize = useCallback(async (): Promise<CardPayload | null> => {
    const mp = sdk.current;
    if (!mp) return null;
    const digits = document_.replace(/\D/g, '');
    const typed = {
      name: name.trim().length < 3 ? 'Escreva o nome como está no cartão.' : undefined,
      document: isValidCpfCnpj(digits) ? undefined : 'Confira o CPF ou CNPJ.',
    };
    setErrors((current) => ({ ...current, ...typed, form: undefined }));
    if (typed.name || typed.document) return null;

    let brand: string | undefined;
    if (bin.current) {
      const methods = (await mp.getPaymentMethods({ bin: bin.current }).catch(() => null))?.results ?? [];
      const credit = methods.find((method) => method.payment_type_id === 'credit_card');
      if (methods.length && !credit) {
        setErrors((current) => ({ ...current, cardNumber: 'Este cartão não é de crédito. Use um cartão de crédito.' }));
        return null;
      }
      brand = credit?.id;
    }
    try {
      const token = await mp.fields.createCardToken({ cardholderName: name.trim(), identificationType: digits.length > 11 ? 'CNPJ' : 'CPF', identificationNumber: digits });
      if (!token?.id) throw new Error('token');
      const device = deviceId();
      return {
        cardToken: token.id,
        ...(brand && /^[a-z_]{2,20}$/.test(brand) ? { cardBrand: brand } : {}),
        ...(/^\d{4}$/.test(token.last_four_digits ?? '') ? { cardLast4: token.last_four_digits } : {}),
        ...(device ? { deviceId: device } : {}),
      };
    } catch (problem) {
      const wrong = (Array.isArray(problem) ? problem : []).map((one: { field?: string }) => one?.field ?? '').filter(isField);
      setErrors((current) => ({ ...current, ...Object.fromEntries(wrong.map((field) => [field, FIELD_ERROR[field]])), form: wrong.length ? undefined : 'Confira os dados do cartão e tente de novo.' }));
      return null;
    }
  }, [name, document_]);
  useImperativeHandle(ref, () => ({ tokenize }), [tokenize]);

  const secure = (field: SecureFieldName, label: string) => (
    <div>
      <p id={`${prefix}-${field}-label`} className="text-sm font-semibold">{label}</p>
      <div
        id={`${prefix}-${field}`}
        role="group"
        aria-labelledby={`${prefix}-${field}-label`}
        className={`mt-2 h-12 overflow-hidden text-sm rounded-xl border bg-white px-4 transition-colors ${errors[field] ? 'border-red-500' : focused === field ? 'border-primary-600 ring-2 ring-primary/30' : 'border-surface-line'}`}
      />
      <Problem>{errors[field]}</Problem>
    </div>
  );

  return (
    <div className="space-y-4">
      {state === 'loading' ? <p role="status" className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Abrindo o pagamento seguro…</p> : null}
      {state === 'failed' ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <p>Não foi possível abrir os campos do cartão. Verifique a internet ou desligue o bloqueador de anúncios.</p>
          <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => { setState('loading'); setAttempt((n) => n + 1); }}>Tentar de novo</Button>
        </div>
      ) : null}
      <div className={state === 'failed' ? 'hidden' : 'space-y-4'}>
        {secure('cardNumber', 'Número do cartão')}
        <div className="grid grid-cols-2 gap-4">
          {secure('expirationDate', 'Validade')}
          {secure('securityCode', 'Código (CVV)')}
        </div>
        <label className="block text-sm font-semibold">
          Nome no cartão
          <Input className="mt-2 font-normal" autoComplete="cc-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
          <Problem>{errors.name}</Problem>
        </label>
        <label className="block text-sm font-semibold">
          CPF ou CNPJ do dono do cartão
          <Input className="mt-2 font-normal" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={document_} onChange={(e) => setDocument(maskCpfCnpj(e.target.value))} aria-invalid={!!errors.document} />
          <Problem>{errors.document}</Problem>
        </label>
        <Problem>{errors.form}</Problem>
      </div>
      <p className="flex items-start gap-2 text-xs text-graphite-500">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>Os dados do cartão e o CPF vão direto para o Mercado Pago. A Lumina guarda só a bandeira e os quatro últimos números.</span>
      </p>
    </div>
  );
});

const Problem = ({ children }: { children: ReactNode }) => (children ? <span role="alert" className="mt-1.5 block text-xs font-medium text-red-700">{children}</span> : null);
