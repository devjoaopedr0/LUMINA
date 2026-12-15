/** Beta fechado: marcos de uso, feedback e métricas (docs/BETA_OBSERVABILIDADE.md). */
import { apiTrackEvent } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';

/** Mesma lista do servidor (lumina-backend/src/beta/beta-metrics.ts). */
export type ProductEventName =
  | 'onboarding_started'
  | 'onboarding_step'
  | 'onboarding_completed'
  | 'onboarding_skipped'
  | 'next_step_shown'
  | 'next_step_clicked'
  | 'feedback_opened';

/**
 * Registra um marco de uso. Nunca atrapalha a tela: sem login ou com erro,
 * simplesmente não registra. Mande só o passo (identificador curto) e a tela.
 */
export function trackEvent(name: ProductEventName, props?: { step?: string; page?: string }): void {
  const token = getAccessToken();
  if (!token) return;
  void apiTrackEvent(token, name, props).catch(() => undefined);
}

export type FeedbackKind = 'BUG' | 'IDEA' | 'PRAISE' | 'OTHER';
export type FeedbackStatus = 'NEW' | 'READ' | 'DONE';

export const FEEDBACK_KIND_LABEL: Record<FeedbackKind, string> = {
  BUG: 'Algo deu errado',
  IDEA: 'Ideia ou sugestão',
  PRAISE: 'Gostei',
  OTHER: 'Outro assunto',
};

export const FEEDBACK_STATUS_LABEL: Record<FeedbackStatus, string> = {
  NEW: 'Novos',
  READ: 'Lidos',
  DONE: 'Resolvidos',
};

export interface FeedbackItem {
  id: string;
  createdAt: string;
  kind: FeedbackKind;
  message: string;
  page: string | null;
  status: FeedbackStatus;
  handledAt: string | null;
  author: { name: string | null; email: string; accountType: string } | null;
}

export interface FeedbackList {
  items: FeedbackItem[];
  counts: Record<FeedbackStatus, number>;
}

export interface BetaMetrics {
  days: number;
  signups: number;
  activation: { activated: number; rate: number | null; withinDays: number };
  funnel: { step: string; label: string; users: number; rate: number | null; medianHoursToFirst: number | null }[];
  retention: {
    cohorts: { weekStart: string; size: number; weeks: Record<string, number | null> }[];
    overall: Record<string, number | null>;
  };
  events: { name: string; label: string; users: number }[];
  active: { last7: number; last30: number };
}

/** 0,4567 → "46%"; vazio → "—". */
export const percent = (rate: number | null | undefined) => (rate === null || rate === undefined ? '—' : `${Math.round(rate * 100)}%`);

/** Horas até a primeira vez: "3 h", "2,5 dias". */
export function hoursLabel(hours: number | null): string {
  if (hours === null) return '—';
  if (hours < 48) return `${Math.round(hours)} h`;
  return `${(hours / 24).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`;
}
