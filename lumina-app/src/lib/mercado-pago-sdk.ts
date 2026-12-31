/**
 * MercadoPago.js: os campos do cartão são quadros do próprio Mercado Pago dentro
 * da nossa tela. O número, a validade e o código nunca passam pelo código da
 * Lumina; daqui só sai um código de uso único (token).
 */
const SDK_URL = 'https://sdk.mercadopago.com/js/v2';

export type SecureFieldName = 'cardNumber' | 'expirationDate' | 'securityCode';

export interface SecureField {
  mount(containerId: string): SecureField;
  unmount(): void;
  on(event: string, callback: (data: { field: string; bin?: string | null; errorMessages?: { message: string; cause: string }[] }) => void): void;
}

interface PaymentMethod { id: string; payment_type_id: string }

export interface MercadoPagoSdk {
  fields: {
    create(type: SecureFieldName, options: { placeholder?: string; style?: Record<string, string> }): SecureField;
    createCardToken(data: { cardholderName: string; identificationType: string; identificationNumber: string }): Promise<{ id: string; last_four_digits?: string } | void>;
  };
  getPaymentMethods(query: { bin: string }): Promise<{ results?: PaymentMethod[] }>;
}

declare global {
  interface Window {
    MercadoPago?: new (publicKey: string, options: { locale: string }) => MercadoPagoSdk;
    /** Identificação do aparelho criada pelo Mercado Pago contra fraude. */
    MP_DEVICE_SESSION_ID?: string;
  }
}

let loading: Promise<void> | null = null;

export async function loadMercadoPago(publicKey: string): Promise<MercadoPagoSdk> {
  if (!window.MercadoPago) {
    loading ??= new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = SDK_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        // Libera uma nova tentativa (sem internet, bloqueador de anúncios).
        loading = null;
        script.remove();
        reject(new Error('sdk'));
      };
      document.head.appendChild(script);
    });
    await loading;
  }
  if (!window.MercadoPago) throw new Error('sdk');
  return new window.MercadoPago(publicKey, { locale: 'pt-BR' });
}

export function deviceId(): string | undefined {
  const id = window.MP_DEVICE_SESSION_ID;
  return id && /^[\w.:-]{1,200}$/.test(id) ? id : undefined;
}
