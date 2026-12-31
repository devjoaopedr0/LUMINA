/**
 * Catálogo de e-mails: o que cada um é, quem assina e de qual preferência
 * depende. Para criar um tipo novo, ver docs/EMAILS.md.
 */

export type EmailCategory = 'ESSENTIAL' | 'EDUCATIONAL' | 'PROMOTIONAL';
export type EmailSender = 'notifications' | 'support' | 'contact';

export const PREFERENCE_KEYS = ['studyUpdates', 'reviewReminders', 'weeklySummary', 'reengagement', 'productNews', 'promotions'] as const;
export type PreferenceKey = (typeof PREFERENCE_KEYS)[number];

/** Estas só valem com autorização expressa (nascem desligadas). */
export const CONSENT_KEYS: readonly PreferenceKey[] = ['productNews', 'promotions'];

export const PREFERENCE_LABELS: Record<PreferenceKey, string> = {
  studyUpdates: 'Diagnóstico e plano de estudos',
  reviewReminders: 'Lembretes de revisão',
  weeklySummary: 'Resumo semanal',
  reengagement: 'Retorno aos estudos',
  productNews: 'Novidades da plataforma',
  promotions: 'Ofertas e campanhas',
};

/** Sem registro no banco, valem estes. */
export const DEFAULT_PREFERENCES: Record<PreferenceKey, boolean> = {
  studyUpdates: true,
  reviewReminders: true,
  weeklySummary: true,
  reengagement: true,
  productNews: false,
  promotions: false,
};

export interface EmailSpec {
  category: EmailCategory;
  sender: EmailSender;
  /** Obrigatória em tudo que não é essencial. */
  preference?: PreferenceKey;
  /** Conta no limite de frequência (os que respondem a uma ação do aluno não contam). */
  capped?: boolean;
  /** Depois disso a mensagem perdeu o sentido e não sai mais. */
  maxAgeHours: number;
}

const essential = (sender: EmailSender): EmailSpec => ({ category: 'ESSENTIAL', sender, maxAgeHours: 72 });
const educational = (preference: PreferenceKey, capped: boolean, maxAgeHours = 24): EmailSpec => ({
  category: 'EDUCATIONAL', sender: 'notifications', preference, capped, maxAgeHours,
});
const promotional = (preference: PreferenceKey): EmailSpec => ({
  category: 'PROMOTIONAL', sender: 'contact', preference, capped: true, maxAgeHours: 72,
});

/** Mensagens da fila. Verificação e senha vão direto, sem fila: têm segredo. */
export const EMAIL_CATALOG = {
  welcome: essential('notifications'),
  password_changed: essential('notifications'),
  google_linked: essential('notifications'),

  subscription_started: essential('support'),
  payment_confirmed: essential('support'),
  subscription_renewed: essential('support'),
  payment_refused: essential('support'),
  payment_failed: essential('support'),
  payment_refunded: essential('support'),
  subscription_cancelled: essential('support'),
  subscription_expiring: essential('support'),
  annual_renewal_notice: essential('support'),
  annual_renewal_off: essential('support'),
  subscription_expired: essential('support'),
  access_granted: essential('support'),

  diagnostic_completed: educational('studyUpdates', false),
  study_plan_generated: educational('studyUpdates', false),
  review_reminder: educational('reviewReminders', true),
  weekly_summary: educational('weeklySummary', true, 48),
  reengagement: educational('reengagement', true),

  product_news: promotional('productNews'),
  promotion: promotional('promotions'),
} as const satisfies Record<string, EmailSpec>;

export type EmailKind = keyof typeof EMAIL_CATALOG;

export function emailSpec(kind: string): EmailSpec | null {
  return Object.prototype.hasOwnProperty.call(EMAIL_CATALOG, kind) ? EMAIL_CATALOG[kind as EmailKind] : null;
}

/** Referências usadas para montar a mensagem na hora do envio: só ids e datas. */
export type EmailRefs = Record<string, string>;

export const EMAIL_RULES = {
  /** Não essenciais com `capped`: intervalo mínimo e teto em 7 dias. */
  minHoursBetween: 20,
  maxPerWeek: 3,
  /** Não essenciais só saem neste horário (Brasília). */
  sendFromHour: 8,
  sendUntilHour: 20,
  /** Esperas entre tentativas. Somam 21 min: cabem nos 30 min da chave da Brevo. */
  retryDelaysMinutes: [1, 5, 15],
  /** Depois deste tempo a chave da Brevo já pode não barrar a repetição. */
  idempotencyMinutes: 25,
  /** Envio preso em SENDING (processo reiniciado no meio). */
  staleLockMinutes: 5,
  /** Chave inválida ou sem créditos: espera sem gastar tentativas. */
  configurationDelayMinutes: 60,
  /** Cota do serviço esgotada: nova conferência. */
  quotaDelayMinutes: 60,
  batchSize: 20,
  pollSeconds: 30,
  retentionDays: 180,
} as const;
