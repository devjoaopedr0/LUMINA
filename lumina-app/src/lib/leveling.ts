/**
 * Nivelamento (item 42; antes "plano de recuperação"): tipos da API e regras
 * de exibição. O nivelamento identifica lacunas e desenvolve o que falta para
 * o aluno avançar: fundamentos, base, aplicação, avanço, consolidação e
 * reavaliação do domínio.
 */
export type LevelingStepKind = 'VIDEO' | 'EASY' | 'MEDIUM' | 'HARD' | 'REVIEW' | 'REASSESS';
export type LevelingStepState = 'LOCKED' | 'AVAILABLE' | 'DONE' | 'SKIPPED' | 'WAITING';
export type LevelingPlanStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type TopicLevel = 'BASE' | 'INTERMEDIARIO' | 'AVANCADO';
export type LevelingOutcome = 'READY' | 'KEEP_DEVELOPING';

export interface LevelingStep {
  kind: LevelingStepKind;
  title: string;
  questionIds: string[];
  target: number;
  note?: string;
  state: LevelingStepState;
  answered: number;
  correct: number;
  results: Record<string, boolean>;
}

export interface LevelingMaterial {
  id: string;
  title: string;
  kind: string;
  url: string | null;
  hasFile: boolean;
  /** Do próprio assunto (senão, da matéria). */
  sameTopic: boolean;
}

export interface LevelingPlan {
  id: string;
  studentId: string;
  studentName: string;
  createdById: string;
  createdBySelf: boolean;
  classId: string | null;
  subjectId: string;
  topicId: string;
  subjectName: string;
  topicName: string;
  status: LevelingPlanStatus;
  poolInfo: { topic: number; skill: number; subject: number; skills: string[] };
  baselineMastery: number | null;
  currentMastery: number | null;
  reviewAt: string;
  videoWatchedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  trackId: string | null;
  trackPosition: number | null;
  level: TopicLevel | null;
  outcome: LevelingOutcome | null;
  materials: LevelingMaterial[];
  steps: LevelingStep[];
}

export interface DiagnosisGap {
  topicId: string;
  topicName: string;
  masteryScore: number;
  attempts: number;
  level: TopicLevel | null;
  severity: 'CRITICAL' | 'ATTENTION';
  foundationsFirst: string[];
  inProgress: boolean;
}

export interface SubjectDiagnosis {
  subjectId: string;
  subjectName: string;
  averageMastery: number | null;
  studiedTopics: number;
  gaps: DiagnosisGap[];
}

export interface LevelingDiagnosis {
  activeCount: number;
  maxActive: number;
  subjects: SubjectDiagnosis[];
}

export interface LevelingTrack {
  trackId: string;
  plans: LevelingPlan[];
  skipped: string[];
}

/**
 * Nome de cada etapa pelo tipo, e não pelo título guardado: planos criados
 * antes da mudança para Nivelamento têm os títulos antigos no banco.
 */
export function stepTitle(step: Pick<LevelingStep, 'kind'>, topicName: string): string {
  switch (step.kind) {
    case 'VIDEO': return `Fundamentos de ${topicName}: estudar o conteúdo`;
    case 'EASY': return 'Base: questões fáceis';
    case 'MEDIUM': return 'Aplicação: questões médias';
    case 'HARD': return 'Avanço: questões difíceis';
    case 'REVIEW': return 'Consolidação';
    case 'REASSESS': return 'Reavaliação do domínio';
  }
}

export const STEP_STATE_LABEL: Record<LevelingStepState, string> = {
  LOCKED: 'Bloqueada',
  AVAILABLE: 'Agora',
  DONE: 'Concluída',
  SKIPPED: 'Pulada',
  WAITING: 'Agendada',
};

export const PLAN_STATUS_LABEL: Record<LevelingPlanStatus, string> = {
  ACTIVE: 'Em andamento',
  COMPLETED: 'Concluído',
  CANCELLED: 'Cancelado',
};

export const LEVEL_LABEL: Record<TopicLevel, string> = {
  BASE: 'Fundamento',
  INTERMEDIARIO: 'Intermediário',
  AVANCADO: 'Avançado',
};

export const SEVERITY_LABEL: Record<DiagnosisGap['severity'], string> = {
  CRITICAL: 'Lacuna importante',
  ATTENTION: 'Em desenvolvimento',
};

const COUNTED: LevelingStepKind[] = ['EASY', 'MEDIUM', 'HARD', 'REVIEW', 'REASSESS'];

/** % das etapas obrigatórias concluídas (fundamentos e etapas puladas não contam). */
export function planProgress(plan: Pick<LevelingPlan, 'steps'>): number {
  const steps = plan.steps.filter((s) => COUNTED.includes(s.kind) && s.state !== 'SKIPPED');
  if (!steps.length) return 0;
  return Math.round((steps.filter((s) => s.state === 'DONE').length / steps.length) * 100);
}

/** Primeira etapa de questões disponível (o que o aluno faz agora). */
export function currentStep(plan: Pick<LevelingPlan, 'steps'>): LevelingStep | null {
  return plan.steps.find((s) => s.state === 'AVAILABLE' && s.questionIds.length > 0) ?? null;
}

/** Variação do domínio do assunto no nivelamento, em pontos; null sem dados. */
export function masteryDelta(plan: Pick<LevelingPlan, 'baselineMastery' | 'currentMastery'>): number | null {
  if (plan.baselineMastery === null || plan.currentMastery === null) return null;
  return plan.currentMastery - plan.baselineMastery;
}

/** Explica de onde vieram as questões, quando o assunto sozinho não bastou. */
export function poolSummary(info: LevelingPlan['poolInfo']): string | null {
  if (info.skill === 0 && info.subject === 0) return null;
  const parts = [`${info.topic} do assunto`];
  if (info.skill) parts.push(`${info.skill} da mesma habilidade do ENEM`);
  if (info.subject) parts.push(`${info.subject} da matéria`);
  return `O banco tem poucas questões deste assunto; o nivelamento usa ${parts.join(', ')}.`;
}

/** O que a reavaliação diz: avançar ou seguir desenvolvendo o assunto. */
export function outcomeText(plan: Pick<LevelingPlan, 'outcome' | 'topicName' | 'baselineMastery' | 'currentMastery'>): string {
  const delta = masteryDelta(plan);
  const change = delta === null ? '' : ` Domínio: ${plan.baselineMastery} → ${plan.currentMastery} (${delta >= 0 ? '+' : ''}${delta} pontos).`;
  if (plan.outcome === 'READY') return `Pronto para avançar: ${plan.topicName} está consolidado.${change}`;
  if (plan.outcome === 'KEEP_DEVELOPING') return `${plan.topicName} ainda está em desenvolvimento. Um novo ciclo, com outras questões, ajuda a firmar a base.${change}`;
  return `Nivelamento concluído. O domínio do assunto segue no mapa de domínio.${change}`;
}

/** Frase das bases que vêm antes de uma lacuna mais avançada. */
export function foundationsHint(gap: Pick<DiagnosisGap, 'foundationsFirst'>): string | null {
  if (!gap.foundationsFirst.length) return null;
  return `Antes, vale firmar: ${gap.foundationsFirst.join(', ')}.`;
}
