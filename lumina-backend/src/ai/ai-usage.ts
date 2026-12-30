/**
 * Registro de tokens de IA: quanto cada função, operação, categoria e aluno gastam.
 *
 * Quem chama a IA declara a função (e o usuário, quando há) com
 * `withAiUsage({ feature, userId }, () => ...)` ou abre uma operação com
 * `withAiOperation({ feature, userId }, () => ...)`. O AiService lê esse
 * contexto e grava os tokens que o provedor devolveu em `ai_usage_events`.
 * O contexto atravessa as promessas (AsyncLocalStorage), então chamadas em
 * paralelo, como as 10 da correção de redação, ficam todas na mesma operação.
 *
 * Operação = o que o usuário pediu (uma mensagem, uma correção completa, uma
 * geração de flashcards, uma questão escaneada, um resumo, uma leitura de
 * página). Todas as chamadas ao provedor dessa operação — inclusive retries,
 * fallbacks e falhas — levam o mesmo `operationId`.
 *
 * Categoria = quem paga a conta: STUDENT (alunos), ADMIN (administração e
 * tarefas da plataforma) ou INSTITUTIONAL (equipe e instituições).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

export const AI_FEATURES = [
  'LUMINIA_CHAT',
  'WEEKLY_COMMENT',
  'TOPIC_LESSON',
  'SIMILAR_QUESTION',
  'ANSWER_KEY',
  'ESSAY_OCR',
  'ESSAY_GRADING',
  'ESSAY_REVIEW',
  'FLASHCARDS',
  'MATERIALS',
  'NOTEBOOK',
  'QUESTION_SCAN',
  'SOLUTION_REVIEW',
  'ENEM_SKILLS',
  'EXAM_IMPORT',
  'QUESTION_GENERATION',
  'QUESTION_ADAPTATION',
  'OTHER',
] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export const AI_FEATURE_LABEL: Record<AiFeature, string> = {
  LUMINIA_CHAT: 'LuminIA (chat)',
  WEEKLY_COMMENT: 'Comentário da semana',
  TOPIC_LESSON: 'Resumo de teoria',
  SIMILAR_QUESTION: 'Questão parecida',
  ANSWER_KEY: 'Gabarito inteligente',
  ESSAY_OCR: 'Leitura de foto da redação',
  ESSAY_GRADING: 'Correção de redação',
  ESSAY_REVIEW: 'Sugestão na revisão humana',
  FLASHCARDS: 'Flashcards',
  MATERIALS: 'Materiais da turma',
  NOTEBOOK: 'Cadernos',
  QUESTION_SCAN: 'Scanner de questões',
  SOLUTION_REVIEW: 'Resolução de questões',
  ENEM_SKILLS: 'Habilidades do ENEM',
  EXAM_IMPORT: 'Importação de provas em PDF',
  QUESTION_GENERATION: 'Questões geradas pela LuminIA',
  QUESTION_ADAPTATION: 'Adaptação de questões',
  OTHER: 'Outras',
};

export const AI_USAGE_CATEGORIES = ['STUDENT', 'ADMIN', 'INSTITUTIONAL'] as const;
export type AiUsageCategory = (typeof AI_USAGE_CATEGORIES)[number];

export const AI_USAGE_CATEGORY_LABEL: Record<AiUsageCategory, string> = {
  STUDENT: 'Alunos',
  ADMIN: 'Administração',
  INSTITUTIONAL: 'Instituições e equipe',
};

/** Operações administrativas: não consomem créditos de aluno e contam em ADMIN. */
export const ADMIN_AI_FEATURES: readonly AiFeature[] = ['ENEM_SKILLS', 'EXAM_IMPORT', 'QUESTION_GENERATION'];

export function isAdminAiFeature(feature: string): boolean {
  return (ADMIN_AI_FEATURES as readonly string[]).includes(feature);
}

export function normalizeUsageCategory(value: unknown): AiUsageCategory | null {
  return typeof value === 'string' && (AI_USAGE_CATEGORIES as readonly string[]).includes(value) ? (value as AiUsageCategory) : null;
}

/** Categoria a partir do tipo de conta; null quando o tipo não é conhecido. */
export function categoryForAccountType(accountType?: string | null): AiUsageCategory | null {
  switch (accountType) {
    case 'STUDENT_INDEPENDENT':
    case 'STUDENT_INSTITUTION':
      return 'STUDENT';
    case 'TEACHER':
    case 'COORDINATOR':
    case 'DIRECTOR':
      return 'INSTITUTIONAL';
    case 'ADMIN':
      return 'ADMIN';
    default:
      return null;
  }
}

export interface AiUsageContext {
  feature: AiFeature;
  /** Quem provocou a chamada. Vazio em tarefas da plataforma (classificar o banco). */
  userId?: string | null;
  category?: AiUsageCategory | null;
  /** Agrupa as chamadas ao provedor de uma mesma operação. */
  operationId?: string | null;
}

const storage = new AsyncLocalStorage<AiUsageContext>();

/**
 * Um contexto interno sem usuário/categoria/operação herda os do externo
 * (a função mais de dentro vale). Para uma operação nova, use
 * `withAiOperation` ou passe um `operationId` novo.
 */
export function withAiUsage<T>(context: AiUsageContext, run: () => Promise<T>): Promise<T> {
  const outer = storage.getStore();
  return storage.run(
    {
      ...context,
      userId: context.userId ?? outer?.userId ?? null,
      category: context.category ?? outer?.category ?? null,
      operationId: context.operationId ?? outer?.operationId ?? null,
    },
    run,
  );
}

export function newAiOperationId(): string {
  return randomUUID();
}

/**
 * Abre uma operação de IA. Se já houver uma operação em andamento (ex.: a
 * correção completa chamando a etapa de notas), reaproveita o mesmo id para
 * que todas as chamadas continuem agrupadas; para uma operação nova dentro de
 * outra, passe `operationId` explicitamente.
 */
export function withAiOperation<T>(context: AiUsageContext, run: () => Promise<T>): Promise<T> {
  const outer = storage.getStore();
  const operationId = context.operationId ?? outer?.operationId ?? newAiOperationId();
  return withAiUsage({ ...context, operationId }, run);
}

export function currentAiUsage(): AiUsageContext | undefined {
  return storage.getStore();
}

export interface TokenUsage {
  inputTokens: number;
  /** Saída cobrada, raciocínio incluído. */
  outputTokens: number;
  /** Parte da saída gasta em raciocínio (informativo). */
  reasoningTokens: number;
  /** Parte da entrada servida do cache (mais barata). */
  cachedTokens: number;
}

/** Desfecho de uma chamada ao provedor. Linhas antigas (sem status) valem OK. */
export type AiUsageStatus = 'OK' | 'EMPTY' | 'ERROR';

export const ZERO_TOKEN_USAGE: TokenUsage = { inputTokens: 0, outputTokens: 0, reasoningTokens: 0, cachedTokens: 0 };

const int = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0);

/**
 * `usage` das APIs compatíveis com a da OpenAI (OpenAI, Gemini, Groq,
 * OpenRouter). Alguns provedores contam o raciocínio dentro de
 * `completion_tokens`, outros só no total. A saída cobrada é o maior dos dois.
 */
export function readOpenAiUsage(data: unknown): TokenUsage | null {
  const usage = (data as { usage?: Record<string, unknown> } | null)?.usage;
  if (!usage || typeof usage !== 'object') return null;
  const input = int(usage.prompt_tokens);
  const completion = int(usage.completion_tokens);
  const total = int(usage.total_tokens);
  const details = (usage.completion_tokens_details ?? {}) as Record<string, unknown>;
  const promptDetails = (usage.prompt_tokens_details ?? {}) as Record<string, unknown>;
  const output = Math.max(completion, total - input);
  if (!input && !output) return null;
  return {
    inputTokens: input,
    outputTokens: output,
    reasoningTokens: Math.max(int(details.reasoning_tokens), output - completion),
    cachedTokens: Math.min(input, int(promptDetails.cached_tokens)),
  };
}

/** `usage` da API da Anthropic. */
export function readAnthropicUsage(data: unknown): TokenUsage | null {
  const usage = (data as { usage?: Record<string, unknown> } | null)?.usage;
  if (!usage || typeof usage !== 'object') return null;
  const cached = int(usage.cache_read_input_tokens);
  const input = int(usage.input_tokens) + cached + int(usage.cache_creation_input_tokens);
  const output = int(usage.output_tokens);
  if (!input && !output) return null;
  return { inputTokens: input, outputTokens: output, reasoningTokens: 0, cachedTokens: cached };
}

/** Preço em US$ por milhão de tokens. */
export interface ModelPrice {
  input: number;
  output: number;
  cachedInput?: number;
}

/**
 * Preços conhecidos (US$/milhão), conferidos em 29/12/2026 nas páginas
 * oficiais do Google (aistudio.google.com/docs/pricing) e do Groq
 * (console.groq.com/docs/models). O Google não lista mais gemini-3.5-flash e
 * gemini-3.7-flash: os valores deles vêm de agregadores. Sobrescreva com
 * AI_MODEL_PRICES quando o provedor mudar a tabela (o custo de cada chamada
 * fica gravado com o preço vigente naquele momento).
 *
 * Modelos que não estão aqui e não terminam em `:free` ficam sem custo
 * (null) e aparecem no relatório como "sem preço" — nunca como zero.
 */
export const DEFAULT_MODEL_PRICES: Record<string, ModelPrice> = {
  // Google Gemini (AI Studio / API paga).
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5, cachedInput: 0.03 },
  'gemini-3.5-flash': { input: 1.5, output: 9, cachedInput: 0.15 },
  'gemini-3.6-flash': { input: 0.75, output: 3.75, cachedInput: 0.075 },
  'gemini-3.7-flash': { input: 0.75, output: 3.75, cachedInput: 0.075 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75, cachedInput: 0.075 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5, cachedInput: 0.025 },
  // Groq.
  'openai/gpt-oss-120b': { input: 0.33, output: 0.71, cachedInput: 0.17 },
  'openai/gpt-oss-20b': { input: 0.17, output: 0.36, cachedInput: 0.09 },
  // Fallbacks de código (OpenAI e Anthropic).
  'gpt-4o-mini': { input: 0.15, output: 0.6, cachedInput: 0.075 },
  'claude-3-haiku-20240307': { input: 0.25, output: 1.25, cachedInput: 0.03 },
  // Roteador gratuito do OpenRouter: escolhe só modelos :free, sem cobrança.
  'openrouter/free': { input: 0, output: 0 },
};

/**
 * Mudanças já anunciadas, aplicadas sozinhas na data. O Google cobra o preço
 * promocional "até 31/12/2026" (contado no fuso do Pacífico).
 */
const SCHEDULED_MODEL_PRICES: { from: Date; prices: Record<string, ModelPrice> }[] = [
  {
    from: new Date('2027-01-01T00:00:00-08:00'),
    prices: {
      'gemini-3.6-flash': { input: 1.5, output: 7.5, cachedInput: 0.15 },
      'gemini-3.7-flash': { input: 1.5, output: 7.5, cachedInput: 0.15 },
      'gemini-3.8-flash': { input: 1.5, output: 7.5, cachedInput: 0.15 },
    },
  },
];

/** AI_MODEL_PRICES = "gemini-3.5-flash-lite=0.30/2.50/0.03;gpt-4o-mini=0.15/0.60". */
export function parseModelPrices(raw: string | undefined, now = new Date()): Record<string, ModelPrice> {
  const prices: Record<string, ModelPrice> = { ...DEFAULT_MODEL_PRICES };
  for (const change of SCHEDULED_MODEL_PRICES) if (now >= change.from) Object.assign(prices, change.prices);
  for (const entry of (raw ?? '').split(/[;\n]/)) {
    const [name, values] = entry.split('=').map((part) => part?.trim());
    if (!name || !values) continue;
    const [input, output, cachedInput] = values.split('/').map(Number);
    if (!Number.isFinite(input) || !Number.isFinite(output)) continue;
    prices[name.toLowerCase()] = { input, output, ...(Number.isFinite(cachedInput) ? { cachedInput } : {}) };
  }
  return prices;
}

/**
 * Preço de um modelo gravado como "gemini:gemini-3.5-flash-lite" ou só
 * "gemini-3.5-flash-lite". Modelos gratuitos do OpenRouter (":free") e o
 * roteador `openrouter/free` custam zero. Sem preço conhecido: null (o
 * relatório lista à parte).
 */
export function priceFor(model: string, prices: Record<string, ModelPrice>): ModelPrice | null {
  const name = model.toLowerCase();
  if (name.endsWith(':free') || name === 'openrouter/free') return { input: 0, output: 0 };
  if (prices[name]) return prices[name];
  const bare = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name;
  if (prices[bare]) return prices[bare];
  const last = bare.split('/').pop() ?? bare;
  return prices[last] ?? null;
}

export function costUsd(usage: Pick<TokenUsage, 'inputTokens' | 'outputTokens' | 'cachedTokens'>, price: ModelPrice): number {
  const cached = Math.min(usage.cachedTokens, usage.inputTokens);
  const fresh = usage.inputTokens - cached;
  return (fresh * price.input + cached * (price.cachedInput ?? price.input) + usage.outputTokens * price.output) / 1_000_000;
}

/** Cotação US$→R$ da configuração (AI_USD_BRL); 5,5 quando falta ou é inválida. */
export function usdToBrlRate(raw: string | undefined): number {
  const rate = Number(raw);
  return Number.isFinite(rate) && rate > 0 ? rate : 5.5;
}

/**
 * Custo de uma chamada para gravar junto com os tokens: o preço vale o do
 * momento da chamada, e uma mudança de preço depois não reescreve o passado.
 * Modelo sem preço: null (o relatório mostra esse uso à parte, sem chutar).
 */
export function callCostUsd(model: string, usage: TokenUsage, prices: Record<string, ModelPrice>): number | null {
  const price = priceFor(model, prices);
  return price ? Number(costUsd(usage, price).toFixed(8)) : null;
}
