/**
 * Cliente mínimo do Mercado Pago (Checkout Pro e Assinaturas):
 * https://www.mercadopago.com.br/developers/pt/reference
 *
 * A Lumina nunca recebe o número do cartão nem o CPF: ou o aluno paga na página
 * deles, ou o navegador troca o cartão por um código de uso único. O ambiente (teste ou produção) é o da credencial.
 */
import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { MercadoPagoCharge, MercadoPagoPreapproval } from './mercado-pago-recurring';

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
  date_of_expiration?: string | null;
  /** Só no Pix. */
  point_of_interaction?: { transaction_data?: { qr_code?: string | null; qr_code_base64?: string | null } | null } | null;
}

export interface MercadoPagoPreference {
  id: string;
  init_point: string;
}

export class MercadoPagoError extends HttpException {
  constructor(message: string, readonly upstreamStatus?: number, readonly upstreamMessage = '') {
    super(message, HttpStatus.BAD_GATEWAY);
  }

  /** Sem resposta ou com erro deles, a operação pode ter sido feita mesmo assim. */
  get uncertain(): boolean {
    return this.upstreamStatus === undefined || this.upstreamStatus >= 500;
  }

  /** O cartão (ou o código dele) foi recusado; nada foi criado. */
  get cardRefused(): boolean {
    return !this.uncertain && /card|cvv|cc_|token|payment.?method/i.test(this.upstreamMessage);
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
      throw new MercadoPagoError('O Mercado Pago não aceitou a operação. Tente de novo em instantes.', response.status, String(message ?? '').slice(0, 200));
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

  /** Assinatura: com `card_token_id` já nasce autorizada; sem ele, o cartão é cadastrado na página deles. */
  createPreapproval(input: object, headers: Record<string, string> = {}): Promise<MercadoPagoPreapproval> {
    return this.request('POST', '/preapproval', input, headers, 20_000);
  }

  updatePreapproval(id: string, input: object, headers: Record<string, string> = {}): Promise<MercadoPagoPreapproval> {
    return this.request('PUT', `/preapproval/${encodeURIComponent(id)}`, input, headers, 20_000);
  }

  /** Assinatura criada com uma referência nossa. O filtro é refeito aqui: não dá para confiar só no deles. */
  async findPreapproval(externalReference: string): Promise<MercadoPagoPreapproval | null> {
    const query = new URLSearchParams({ external_reference: externalReference, sort: 'date_created:desc', limit: '50' });
    const { results = [] } = await this.request<{ results?: MercadoPagoPreapproval[] }>('GET', `/preapproval/search?${query}`);
    return results.find((one) => one.external_reference === externalReference) ?? null;
  }

  getPreapproval(id: string): Promise<MercadoPagoPreapproval> {
    return this.request('GET', `/preapproval/${encodeURIComponent(id)}`);
  }

  /** Definitivo: uma assinatura cancelada não volta. */
  cancelPreapproval(id: string): Promise<unknown> {
    return this.request('PUT', `/preapproval/${encodeURIComponent(id)}`, { status: 'cancelled' }, {}, 20_000);
  }

  getCharge(id: string): Promise<MercadoPagoCharge> {
    return this.request('GET', `/authorized_payments/${encodeURIComponent(id)}`);
  }

  /** Cobranças de uma assinatura (todas) ou a que gerou um pagamento. A API não garante a ordem. */
  async findCharges(filter: { preapproval_id: string } | { payment_id: string }): Promise<MercadoPagoCharge[]> {
    const charges: MercadoPagoCharge[] = [];
    for (let page = 0; page < 20; page++) {
      const query = new URLSearchParams({ ...filter, limit: '15', offset: String(charges.length) });
      const { results = [], paging } = await this.request<{ results?: MercadoPagoCharge[]; paging?: { total?: number } }>('GET', `/authorized_payments/search?${query}`);
      charges.push(...results);
      if (!results.length || charges.length >= (paging?.total ?? 0)) break;
    }
    return charges;
  }

  /** Cobrança direta; aqui só é usada no Pix. */
  createPayment(input: object, idempotencyKey: string): Promise<MercadoPagoPayment> {
    return this.request('POST', '/v1/payments', input, { 'X-Idempotency-Key': idempotencyKey }, 20_000);
  }

  /** Só funciona enquanto ninguém pagou. */
  cancelPayment(paymentId: string): Promise<unknown> {
    return this.request('PUT', `/v1/payments/${encodeURIComponent(paymentId)}`, { status: 'cancelled' });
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
