import type { TakeResult } from '../common/shared-limits.service';
import type { EmailQuotas } from './email-config';
import { EmailProvider, EmailProviderError, OutgoingEmail } from './email-provider';

const DAY = 24 * 60 * 60_000;
type Take = (key: string, max: number, windowMs: number) => Promise<TakeResult>;

/**
 * Dois serviços (EMAIL_PROVIDER=dual):
 * - essenciais saem pela Brevo, com o Resend de reserva;
 * - os demais saem só pelo Resend e nunca usam a reserva.
 *
 * A chave contra repetição de um serviço não vale no outro. Por isso só há
 * troca quando o primeiro recusou com certeza. Depois de uma falha sem
 * resposta, a mensagem fica presa ao mesmo serviço, mesmo nas novas tentativas.
 */
export class DualEmailProvider implements EmailProvider {
  readonly name = 'dual';

  constructor(
    private readonly brevo: EmailProvider,
    private readonly resend: EmailProvider,
    private readonly quotas: EmailQuotas,
    private readonly take: Take,
    private readonly warn: (message: string) => void = () => undefined,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async send(email: OutgoingEmail): Promise<{ messageId: string | null }> {
    const essential = email.category === 'ESSENTIAL';
    const order = essential ? [this.brevo, this.resend] : [this.resend];
    const pinned = email.route?.provider ?? null;
    const candidates = pinned ? order.filter((provider) => provider.name === pinned) : order;

    let refusal: EmailProviderError | null = null;
    let tried = false;
    for (const provider of candidates) {
      if (!(await this.reserve(provider.name, essential))) continue;
      tried = true;
      // Gravado antes do envio: se a instância parar no meio, já se sabe por onde foi.
      if (!pinned) await email.route?.save(provider.name);
      try {
        return await provider.send(email);
      } catch (error) {
        if (!(error instanceof EmailProviderError)) throw error;
        // Sem resposta (pode ter saído) ou mensagem inválida: não troca.
        if (error.failure === 'ambiguous' || error.failure === 'permanent') throw error;
        refusal = error;
        if (error.failure === 'configuration') this.warn(`${provider.name} recusou o envio (${error.code}). Confira a chave, o remetente e os créditos.`);
      }
    }

    // Todos recusaram com certeza: a próxima tentativa pode escolher de novo.
    if (!pinned && tried) await email.route?.save(null);
    if (!refusal) throw new EmailProviderError('postponed', 'quota');
    // Um problema no Resend não pode pausar os essenciais, que usam a Brevo.
    if (refusal.failure === 'configuration' && !essential) throw new EmailProviderError('postponed', refusal.code);
    throw refusal;
  }

  /** Conta o envio. Sem o contador, só os essenciais seguem. */
  private async reserve(provider: string, essential: boolean): Promise<boolean> {
    const iso = this.now().toISOString(); // Dia e mês em UTC, como no Resend.
    const day = iso.slice(0, 10);
    const month = iso.slice(0, 7);
    const q = this.quotas;
    const checks: Array<[string, number, number]> = [];
    if (provider === 'brevo') {
      checks.push([`email:brevo:${day}`, q.brevoDaily, 2 * DAY]);
    } else {
      if (!essential) {
        checks.push([`email:resend:others:${day}`, q.resendDaily - q.resendReserve, 2 * DAY]);
        checks.push([`email:resend:others:${month}`, q.resendMonthly - q.resendReserve * 30, 40 * DAY]);
      }
      checks.push([`email:resend:${day}`, q.resendDaily, 2 * DAY], [`email:resend:${month}`, q.resendMonthly, 40 * DAY]);
    }
    for (const [key, max, windowMs] of checks) {
      const result = await this.take(key, max, windowMs);
      if (!result) {
        if (essential) continue;
        return false;
      }
      if (!result.allowed) return false;
      if (result.count === Math.ceil(max * 0.8)) this.warn(`80% do limite usado: ${key} (${result.count} de ${max}).`);
    }
    return true;
  }
}
