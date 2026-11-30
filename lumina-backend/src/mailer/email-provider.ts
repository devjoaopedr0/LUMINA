import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TakeResult } from '../common/shared-limits.service';
import { EmailConfig } from './email-config';
import { DualEmailProvider } from './email-router';

export interface OutgoingEmail {
  /** UUID da mensagem. Repetir o envio com a mesma chave não gera outro e-mail. */
  idempotencyKey: string;
  kind: string;
  category: string;
  from: { name: string; email: string };
  replyTo: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Modo com dois serviços: por qual esta mensagem foi (ver email-router.ts). */
  route?: EmailRoute;
}

export interface EmailRoute {
  provider: string | null;
  save(provider: string | null): Promise<void>;
}

/** O que o resto do sistema conhece: trocar de provedor é implementar isto. */
export interface EmailProvider {
  readonly name: string;
  send(email: OutgoingEmail): Promise<{ messageId: string | null }>;
}

/**
 * transient: falha passageira, e o provedor não aceitou a mensagem.
 * ambiguous: sem resposta; pode ou não ter sido aceita.
 * configuration: chave, remetente ou créditos; nenhuma mensagem vai sair.
 * permanent: esta mensagem não vai ser aceita nunca.
 * postponed: a cota acabou, e a mensagem espera sem gastar tentativas.
 */
export type EmailFailure = 'transient' | 'ambiguous' | 'configuration' | 'permanent' | 'postponed';

/** Só código e status: o corpo da resposta pode ter dado pessoal e iria para o log. */
export class EmailProviderError extends Error {
  constructor(
    readonly failure: EmailFailure,
    readonly code: string,
    readonly retryAfterMs: number | null = null,
  ) {
    super(`Falha no envio de e-mail (${failure}: ${code})`);
    this.name = 'EmailProviderError';
  }
}

type Fetch = typeof fetch;

async function post(fetchFn: Fetch, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) {
  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw new EmailProviderError('ambiguous', (error as Error).name === 'TimeoutError' ? 'timeout' : 'network');
  }
  const json = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  return { response, json };
}

function failureFor(status: number): EmailFailure {
  if (status === 401 || status === 402 || status === 403) return 'configuration';
  if (status === 429) return 'transient';
  // 5xx e 408 podem chegar depois de o provedor ter aceitado a mensagem.
  if (status === 408 || status >= 500) return 'ambiguous';
  return 'permanent';
}

/** Códigos da Brevo são fixos; qualquer outra coisa fica fora do log. */
const safeCode = (value: unknown, status: number) =>
  typeof value === 'string' && /^[A-Za-z_ ]{1,40}$/.test(value) ? `${status}:${value}` : String(status);

/** https://developers.brevo.com/reference/sendtransacemail */
export class BrevoProvider implements EmailProvider {
  readonly name = 'brevo';
  static readonly URL = 'https://api.brevo.com/v3/smtp/email';
  /** Resposta para uma chave já usada nos últimos 30 minutos. */
  private static readonly DUPLICATE = new Set(['duplicate_parameter', 'duplicate_request', 'Request already processed']);
  private static readonly CONFIGURATION = new Set(['unauthorized', 'permission_denied', 'not_enough_credits', 'Insufficient credits']);

  constructor(
    private readonly apiKey: string,
    private readonly timeoutMs: number,
    private readonly fetchFn: Fetch = fetch,
  ) {}

  async send(email: OutgoingEmail) {
    const { response, json } = await post(this.fetchFn, BrevoProvider.URL, { 'api-key': this.apiKey }, {
      sender: email.from,
      to: [{ email: email.to }],
      replyTo: { email: email.replyTo },
      subject: email.subject,
      htmlContent: email.html,
      textContent: email.text,
      // A Brevo lê a chave daqui (corpo), e não dos cabeçalhos HTTP.
      headers: { idempotencyKey: email.idempotencyKey },
      tags: [email.category.toLowerCase(), email.kind],
    }, this.timeoutMs);

    if (response.ok) return { messageId: typeof json?.messageId === 'string' ? json.messageId : null };
    const code = typeof json?.code === 'string' ? json.code : '';
    if (response.status === 400 && BrevoProvider.DUPLICATE.has(code)) return { messageId: null };
    if (BrevoProvider.CONFIGURATION.has(code)) throw new EmailProviderError('configuration', safeCode(code, response.status));
    const reset = Number(response.headers.get('x-sib-ratelimit-reset'));
    const retryAfter = response.status === 429 && Number.isFinite(reset) && reset > 0 ? Math.min(reset, 3600) * 1000 : null;
    throw new EmailProviderError(failureFor(response.status), safeCode(code, response.status), retryAfter);
  }
}

/** Provedor usado antes da Brevo; continua disponível. */
export class ResendProvider implements EmailProvider {
  readonly name = 'resend';

  constructor(
    private readonly apiKey: string,
    /** null = usa o remetente e o endereço de resposta de cada mensagem. */
    private readonly from: string | null,
    private readonly timeoutMs: number,
    private readonly fetchFn: Fetch = fetch,
  ) {}

  async send(email: OutgoingEmail) {
    const { response, json } = await post(this.fetchFn, 'https://api.resend.com/emails', {
      Authorization: `Bearer ${this.apiKey}`,
      'Idempotency-Key': email.idempotencyKey,
    }, {
      from: this.from ?? `${email.from.name} <${email.from.email}>`,
      ...(this.from ? {} : { reply_to: email.replyTo }),
      to: [email.to],
      subject: email.subject,
      html: email.html,
      text: email.text,
    }, this.timeoutMs);
    if (!response.ok) {
      const quota = json?.name === 'daily_quota_exceeded' || json?.name === 'monthly_quota_exceeded';
      throw new EmailProviderError(quota ? 'postponed' : failureFor(response.status), safeCode(json?.name, response.status));
    }
    return { messageId: typeof json?.id === 'string' ? json.id : null };
  }
}

/** Desenvolvimento: grava o e-mail em `.email-preview/` (fora do git) e não envia. */
export class PreviewProvider implements EmailProvider {
  readonly name = 'preview';

  constructor(private readonly dir = join(process.cwd(), '.email-preview')) {}

  async send(email: OutgoingEmail) {
    const file = join(this.dir, `${Date.now()}-${email.kind.replace(/[^a-z_]/g, '')}`);
    await mkdir(this.dir, { recursive: true });
    await writeFile(`${file}.html`, email.html, 'utf8');
    await writeFile(`${file}.txt`, `Assunto: ${email.subject}\nDe: ${email.from.email}\n\n${email.text}`, 'utf8');
    return { messageId: null };
  }
}

/** Testes automatizados: não usa rede nem disco. */
export class NullProvider implements EmailProvider {
  readonly name = 'null';
  async send() {
    return { messageId: null };
  }
}

/** Null quando nada deve ser entregue (desligado em produção). */
export function createEmailProvider(
  config: EmailConfig,
  env: NodeJS.ProcessEnv = process.env,
  take: (key: string, max: number, windowMs: number) => Promise<TakeResult> = async () => null,
  warn?: (message: string) => void,
): EmailProvider | null {
  if (env.VITEST) return new NullProvider();
  if (config.mode === 'off') return env.NODE_ENV === 'production' ? null : new PreviewProvider();
  if (config.provider === 'dual' && config.brevoApiKey && config.resendApiKey) {
    return new DualEmailProvider(
      new BrevoProvider(config.brevoApiKey, config.timeoutMs),
      new ResendProvider(config.resendApiKey, null, config.timeoutMs),
      config.quotas,
      take,
      warn,
    );
  }
  if (config.provider === 'brevo' && config.brevoApiKey) return new BrevoProvider(config.brevoApiKey, config.timeoutMs);
  if (config.provider === 'resend' && config.resendApiKey) return new ResendProvider(config.resendApiKey, config.resendFrom, config.timeoutMs);
  return new PreviewProvider();
}
