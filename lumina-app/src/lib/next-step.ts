/**
 * Primeiros passos e próximo passo do aluno no painel.
 *
 * Tudo sai de dados reais que o painel já carrega: cronograma, diagnóstico,
 * fila de revisão, tarefas do dia, domínio por assunto e respostas. Cada
 * recomendação diz por quê. Sem dados suficientes, a recomendação diz isso
 * em vez de inventar uma dificuldade.
 */

/** Respostas mínimas num assunto para chamá-lo de dificuldade. */
export const MIN_TOPIC_ATTEMPTS = 3;
/** Abaixo disso (em %), o assunto entra como ponto de reforço. */
export const WEAK_TOPIC_ACCURACY = 60;

export interface NextStepTask {
  title: string;
  scheduledMinutes: number;
  topic?: { id: string; name: string; subjectId: string } | null;
}

export interface NextStepTopic {
  topicId: string;
  topic: string;
  subjectId: string;
  subject: string;
  attempts: number;
  correctAttempts: number;
  /** Status do mapa de domínio. */
  status: string;
}

export interface NextStepInput {
  /** null = não carregou; o painel não afirma que falta cronograma sem saber. */
  hasSchedule: boolean | null;
  /** O servidor recomenda o diagnóstico e o aluno não disse "agora não". */
  diagnosticPending: boolean;
  reviews: { due: number; errorNotebook: number; topics: number; flashcards: number; marked: number } | null;
  pendingTasks: NextStepTask[];
  topics: NextStepTopic[];
  answeredQuestions: number;
}

export type NextStepKey = 'schedule' | 'diagnostic' | 'reviews' | 'task' | 'weak-topic' | 'first-questions' | 'practice';

export interface NextStep {
  key: NextStepKey;
  title: string;
  /** Por que esta atividade, em uma ou duas frases. */
  reason: string;
  action: string;
  to: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Assuntos com dificuldade comprovada, do mais fraco para o menos fraco. */
export function weakTopics(topics: NextStepTopic[]): NextStepTopic[] {
  return topics
    .filter((t) => t.attempts >= MIN_TOPIC_ATTEMPTS)
    .filter((t) => t.status === 'PRECISA_REFORCO' || (t.correctAttempts / t.attempts) * 100 < WEAK_TOPIC_ACCURACY)
    .sort((a, b) => a.correctAttempts / a.attempts - b.correctAttempts / b.attempts || b.attempts - a.attempts);
}

function reviewReason(r: NonNullable<NextStepInput['reviews']>): string {
  const parts = [
    r.errorNotebook ? plural(r.errorNotebook, 'questão do caderno de erros', 'questões do caderno de erros') : '',
    r.topics ? plural(r.topics, 'assunto', 'assuntos') : '',
    r.flashcards ? plural(r.flashcards, 'flashcard', 'flashcards') : '',
  ].filter(Boolean);
  const what = parts.length ? ` (${parts.join(', ')})` : '';
  return `${plural(r.due, 'revisão venceu', 'revisões venceram')} hoje${what}. Revisar no dia certo é o que fixa o conteúdo.`;
}

/**
 * Até três passos, do mais importante para o menos. O primeiro é o
 * "próximo passo"; os outros aparecem como "depois".
 */
export function nextSteps(input: NextStepInput): NextStep[] {
  const steps: NextStep[] = [];
  const weak = weakTopics(input.topics);

  if (input.hasSchedule === false) {
    steps.push({
      key: 'schedule',
      title: 'Monte seu cronograma',
      reason: 'Com ele, a Lumina sabe quanto tempo você tem, qual é o seu objetivo e quais matérias priorizar. Leva uns três minutos.',
      action: 'Montar cronograma',
      to: '/app/cronograma',
    });
  }

  if (input.hasSchedule && input.diagnosticPending) {
    steps.push({
      key: 'diagnostic',
      title: 'Faça o diagnóstico inicial',
      reason: 'Ainda não sabemos o que você já domina, e o cronograma trata tudo como conteúdo novo. São poucas questões por área; depois o plano se ajusta ao seu nível.',
      action: 'Fazer diagnóstico',
      to: '/app/cronograma',
    });
  }

  if (input.reviews && input.reviews.due > 0) {
    steps.push({ key: 'reviews', title: 'Faça suas revisões de hoje', reason: reviewReason(input.reviews), action: 'Revisar agora', to: '/app/revisao-espacada' });
  }

  const task = input.pendingTasks[0];
  if (task) {
    const weakOfTask = task.topic ? weak.find((t) => t.topicId === task.topic!.id) : undefined;
    steps.push({
      key: 'task',
      title: task.title,
      reason: weakOfTask
        ? `Você acertou ${weakOfTask.correctAttempts} de ${weakOfTask.attempts} questões de ${weakOfTask.topic}. Esta tarefa do seu cronograma de hoje reforça esse ponto.`
        : `É a próxima tarefa do seu cronograma de hoje (${task.scheduledMinutes} min)${input.pendingTasks.length > 1 ? `; depois dela, ${plural(input.pendingTasks.length - 1, 'outra', 'outras')}` : ''}.`,
      action: 'Começar tarefa',
      to: '/app/cronograma',
    });
  }

  const topic = weak.find((t) => !task?.topic || t.topicId !== task.topic.id);
  if (topic) {
    steps.push({
      key: 'weak-topic',
      title: `Reforce ${topic.topic}`,
      reason: `Você acertou ${topic.correctAttempts} de ${topic.attempts} questões de ${topic.topic} (${topic.subject}). Revise o conteúdo e resolva cinco questões antes de avançar.`,
      action: 'Praticar este assunto',
      to: `/app/questoes?subjectId=${encodeURIComponent(topic.subjectId)}&topicId=${encodeURIComponent(topic.topicId)}`,
    });
  }

  if (input.answeredQuestions === 0) {
    steps.push({
      key: 'first-questions',
      title: 'Resolva suas primeiras questões',
      reason: 'Você ainda não respondeu nenhuma questão. A partir das primeiras respostas, as recomendações passam a usar o seu desempenho.',
      action: 'Abrir questões',
      to: '/app/questoes',
    });
  }

  if (!steps.length) {
    steps.push({
      key: 'practice',
      title: 'Continue praticando',
      reason: weak.length || input.answeredQuestions >= 20
        ? 'Nada pendente para hoje. Uma rodada curta de questões mantém o ritmo.'
        : `Nada pendente para hoje. Com ${plural(input.answeredQuestions, 'resposta', 'respostas')} ainda não dá para apontar uma dificuldade; mais questões deixam a recomendação mais precisa.`,
      action: 'Resolver questões',
      to: '/app/questoes',
    });
  }

  return steps.slice(0, 3);
}

export interface FirstStep {
  key: 'schedule' | 'exams' | 'diagnostic' | 'first-activity';
  title: string;
  detail: string;
  to: string;
  done: boolean;
  optional?: boolean;
}

/** Lista de primeiros passos do aluno novo. */
export function firstSteps(input: { hasSchedule: boolean; examsMarked: number; diagnosticPending: boolean; answeredQuestions: number }): FirstStep[] {
  return [
    { key: 'schedule', title: 'Monte seu cronograma', detail: 'Objetivo, dias e horas de estudo e matérias prioritárias.', to: '/app/cronograma', done: input.hasSchedule },
    { key: 'exams', title: 'Marque suas provas', detail: 'Pode marcar mais de um vestibular; a data organiza a revisão de véspera.', to: '/app/vespera', done: input.examsMarked > 0, optional: true },
    { key: 'diagnostic', title: 'Faça o diagnóstico', detail: input.hasSchedule ? 'Poucas questões por área, para o plano partir do que você já sabe.' : 'Fica disponível depois do cronograma.', to: '/app/cronograma', done: input.hasSchedule && !input.diagnosticPending },
    { key: 'first-activity', title: 'Resolva sua primeira atividade', detail: 'Uma tarefa do cronograma ou algumas questões.', to: '/app/questoes', done: input.answeredQuestions > 0 },
  ];
}

/** A lista some quando os passos obrigatórios estão feitos. */
export function firstStepsDone(steps: FirstStep[]): boolean {
  return steps.every((s) => s.done || s.optional);
}

/** O que já foi registrado dos primeiros passos deste aluno (guardado no navegador). */
export interface OnboardingMemory {
  started: boolean;
  done: string[];
  completed: boolean;
}

export const EMPTY_ONBOARDING: OnboardingMemory = { started: false, done: [], completed: false };

/**
 * Marcos do primeiro acesso a registrar agora, sem repetir: começou (a lista
 * apareceu pela primeira vez), cada passo que ficou feito e a conclusão.
 * Quem já tinha tudo feito na primeira visita não gera marco nenhum.
 */
export function onboardingEvents(steps: FirstStep[], memory: OnboardingMemory): { events: { name: 'onboarding_started' | 'onboarding_step' | 'onboarding_completed'; step?: string }[]; memory: OnboardingMemory } {
  const allDone = firstStepsDone(steps);
  if (!memory.started && allDone) return { events: [], memory };
  const events: { name: 'onboarding_started' | 'onboarding_step' | 'onboarding_completed'; step?: string }[] = [];
  const next: OnboardingMemory = { started: true, done: [...memory.done], completed: memory.completed };
  if (!memory.started) {
    events.push({ name: 'onboarding_started' });
    // O que já estava feito ao começar não é avanço.
    next.done = steps.filter((s) => s.done).map((s) => s.key);
    return { events, memory: next };
  }
  for (const step of steps) {
    if (step.done && !next.done.includes(step.key)) {
      events.push({ name: 'onboarding_step', step: step.key });
      next.done.push(step.key);
    }
  }
  if (allDone && !memory.completed) {
    events.push({ name: 'onboarding_completed' });
    next.completed = true;
  }
  return { events, memory: next };
}

// O aluno que disse "agora não" ao diagnóstico não é perguntado de novo
// para o mesmo cronograma neste navegador.
const DIAGNOSTIC_DISMISSED_PREFIX = 'lumina:diagnostic-dismissed:';

export function diagnosticDismissed(scheduleId: string): boolean {
  try {
    return window.localStorage.getItem(DIAGNOSTIC_DISMISSED_PREFIX + scheduleId) === '1';
  } catch {
    return false;
  }
}

export function markDiagnosticDismissed(scheduleId: string): void {
  try {
    window.localStorage.setItem(DIAGNOSTIC_DISMISSED_PREFIX + scheduleId, '1');
  } catch {
    // Modo privado ou cota cheia: vale só para esta visita.
  }
}
