/**
 * Cliente mínimo do Mercado Pago (Checkout Pro):
 * https://www.mercadopago.com.br/developers/pt/reference
 *
 * A Lumina cria um link de pagamento por aluno (preferência) e nunca recebe
 * dados de cartão nem CPF. O ambiente (teste ou produção) é o da credencial.
 */
import { HttpException, HttpStatus, Logger } from '@nestjs/common';

const BASE_URL = 'https://api.mercadopago.com';

export interface MercadoPagoPayment {
  id: number | string;
  status: string;
  external_reference?: string | null;
  /** Preço do produto; os juros pagos pelo comprador ficam fora deste valor. */
  transaction_amount?: number | string | null;
  currency_id?: string | null;
  date_approved?: string | null;
  installments?: number | null;
  payment_type_id?: string | null;
}

export interface MercadoPagoPreference {
  id: string;
  init_point: string;
}

export class MercadoPagoError extends HttpException {
  constructor(message: string, readonly upstreamStatus?: number) {
    super(message, HttpStatus.BAD_GATEWAY);
  }
}

/** Null quando a cobrança ainda não foi configurada. */
export function mercadoPagoTokenFromEnv(env: Record<string, string | undefined> = process.env): string | null {
  return env.MERCADO_PAGO_ACCESS_TOKEN?.trim() || null;
}

export class MercadoPagoClient {
  private readonly logger = new Logger(MercadoPagoClient.name);

  constructor(
    private readonly accessToken: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private async request<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, headers: Record<string, string> = {}, timeoutMs = 10_000): Promise<T> {
    // O caminho pode ter a referência da assinatura; no log fica só a rota.
    const route = path.split('?')[0];
    let response: Response;
    try {
      response = await this.fetchImpl(`${BASE_URL}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.accessToken}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      this.logger.warn(`Mercado Pago ${method} ${route} falhou: ${error instanceof Error ? error.message : error}`);
      throw new MercadoPagoError('Não foi possível falar com o Mercado Pago. Tente de novo em instantes.');
    }
    const text = await response.text();
    let data: unknown = {};
    try {
      data = text ? (JSON.parse(text) as unknown) : {};
    } catch {
      // Página de erro em HTML: trata como resposta sem corpo.
    }
    if (!response.ok) {
      const message = (data as { message?: string })?.message;
      this.logger.warn(`Mercado Pago ${method} ${route} → ${response.status}: ${String(message ?? '').slice(0, 200)}`);
      // A mensagem da API é técnica e em inglês: fica só no log.
      throw new MercadoPagoError('O Mercado Pago não aceitou a operação. Tente de novo em instantes.', response.status);
    }
    return data as T;
  }

  createPreference(input: object, idempotencyKey: string): Promise<MercadoPagoPreference> {
    return this.request('POST', '/checkout/preferences', input, { 'X-Idempotency-Key': idempotencyKey }, 20_000);
  }

  /** Fecha o link: ninguém mais consegue começar um pagamento por ele. */
  expirePreference(preferenceId: string, now: Date): Promise<unknown> {
    return this.request('PUT', `/checkout/preferences/${encodeURIComponent(preferenceId)}`, {
      expires: true,
      expiration_date_to: now.toISOString().replace('Z', '+00:00'),
    });
  }

  getPayment(paymentId: string): Promise<MercadoPagoPayment> {
    return this.request('GET', `/v1/payments/${encodeURIComponent(paymentId)}`);
  }

  /** Pagamentos de uma assinatura nossa, do mais novo para o mais antigo. */
  async findPayments(externalReference: string): Promise<MercadoPagoPayment[]> {
    const query = new URLSearchParams({
      sort: 'date_created',
      criteria: 'desc',
      external_reference: externalReference,
      range: 'date_created',
      begin_date: 'NOW-3MONTHS',
      end_date: 'NOW',
    });
    const page = await this.request<{ results?: MercadoPagoPayment[] }>('GET', `/v1/payments/search?${query}`);
    return page.results ?? [];
  }

  /** Estorno total. A mesma chave nunca estorna duas vezes. */
  refundPayment(paymentId: string, idempotencyKey: string): Promise<unknown> {
    return this.request('POST', `/v1/payments/${encodeURIComponent(paymentId)}/refunds`, {}, { 'X-Idempotency-Key': idempotencyKey }, 30_000);
  }
}
