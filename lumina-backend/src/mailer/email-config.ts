import { EmailSender, PreferenceKey } from './email-catalog';

export type EmailProviderName = 'brevo' | 'resend' | 'dual' | 'preview';

/** Limites do modo com dois serviços (EMAIL_PROVIDER=dual). */
export interface EmailQuotas {
  brevoDaily: number;
  resendDaily: number;
  resendMonthly: number;
  /** Envios do Resend por dia guardados para os essenciais. */
  resendReserve: number;
}

export interface EmailConfig {
  /**
   * full: tudo ligado (EMAIL_ENABLED=true).
   * auth-only: só verificação e senha pelo Resend, como era antes deste módulo.
   * off: nada sai; em desenvolvimento, verificação e senha viram arquivo local.
   */
  mode: 'full' | 'auth-only' | 'off';
  provider: EmailProviderName;
  brevoApiKey: string | null;
  resendApiKey: string | null;
  /** Remetente completo do Resend ("Nome <email>"). */
  resendFrom: string;
  fromName: string;
  from: Record<EmailSender, string>;
  replyTo: string;
  appUrl: string;
  timeoutMs: number;
  maxRetries: number;
  blockedDomains: string[];
  quotas: EmailQuotas;
  /** Automações ligadas. As que não têm chave própria seguem o `mode`. */
  features: Partial<Record<PreferenceKey, boolean>>;
  /** Por que o envio não está como foi pedido (vai para o log no início). */
  problem: string | null;
}

type Read = (key: string) => unknown;

export function readEmailConfig(read: Read, nodeEnv = process.env.NODE_ENV): EmailConfig {
  const text = (key: string, fallback = '') => {
    const value = read(key);
    return value === undefined || value === null || String(value).trim() === '' ? fallback : String(value).trim();
  };
  const flag = (key: string) => text(key) === 'true';
  const int = (key: string, fallback: number) => {
    const value = Number(text(key, String(fallback)));
    return Number.isInteger(value) && value >= 0 ? value : fallback;
  };

  const brevoApiKey = text('BREVO_API_KEY') || null;
  const resendApiKey = text('RESEND_API_KEY') || null;
  const chosen = text('EMAIL_PROVIDER');
  const provider = (chosen || (resendApiKey ? 'resend' : 'preview')) as EmailProviderName;
  const enabled = text('EMAIL_ENABLED');

  let mode: EmailConfig['mode'] = 'off';
  let problem: string | null = null;
  if (enabled === 'true') {
    if (provider === 'brevo' && !brevoApiKey) problem = 'EMAIL_PROVIDER=brevo, mas BREVO_API_KEY está vazia.';
    else if (provider === 'resend' && !resendApiKey) problem = 'EMAIL_PROVIDER=resend, mas RESEND_API_KEY está vazia.';
    else if (provider === 'dual' && (!brevoApiKey || !resendApiKey)) problem = 'EMAIL_PROVIDER=dual precisa de BREVO_API_KEY e RESEND_API_KEY.';
    else if (provider === 'preview' && nodeEnv === 'production') problem = 'EMAIL_PROVIDER=preview não funciona em produção.';
    else mode = 'full';
  } else if (enabled === '' && !chosen && resendApiKey) {
    mode = 'auth-only';
  }

  return {
    mode,
    provider,
    brevoApiKey,
    resendApiKey,
    resendFrom: text('RESEND_FROM_EMAIL', 'Lumina <onboarding@resend.dev>'),
    fromName: text('EMAIL_FROM_NAME', 'LUMINA'),
    from: {
      notifications: text('EMAIL_FROM_NOTIFICATIONS', 'notificacoes@luminaeduapp.com.br'),
      support: text('EMAIL_FROM_SUPPORT', 'suporte@luminaeduapp.com.br'),
      contact: text('EMAIL_FROM_CONTACT', 'contato@luminaeduapp.com.br'),
    },
    replyTo: text('EMAIL_REPLY_TO', 'luminaeduapp.startup@gmail.com'),
    appUrl: text('FRONTEND_URL', 'http://localhost:5174'),
    timeoutMs: Math.max(1000, int('EMAIL_TIMEOUT_MS', 10_000)),
    maxRetries: Math.min(3, int('EMAIL_MAX_RETRIES', 3)),
    // Contas de teste e demonstração vivem no mesmo banco: nunca recebem.
    blockedDomains: text('EMAIL_BLOCKED_DOMAINS', 'lumina.dev,lumina.app')
      .split(',')
      .map((domain) => domain.trim().toLowerCase())
      .filter(Boolean),
    quotas: {
      brevoDaily: int('EMAIL_BREVO_DAILY_LIMIT', 300),
      resendDaily: int('EMAIL_RESEND_DAILY_LIMIT', 100),
      resendMonthly: int('EMAIL_RESEND_MONTHLY_LIMIT', 3000),
      resendReserve: int('EMAIL_RESEND_RESERVE', 30),
    },
    features: {
      reviewReminders: flag('EMAIL_REVIEW_REMINDER_ENABLED'),
      weeklySummary: flag('EMAIL_WEEKLY_SUMMARY_ENABLED'),
      reengagement: flag('EMAIL_REENGAGEMENT_ENABLED'),
      productNews: flag('EMAIL_MARKETING_ENABLED'),
      promotions: flag('EMAIL_MARKETING_ENABLED'),
    },
    problem,
  };
}
