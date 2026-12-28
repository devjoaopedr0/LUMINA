/**
 * Registro de tokens de IA: quanto cada função e cada aluno gastam.
 *
 * Quem chama a IA declara a função (e o usuário, quando há) com
 * `withAiUsage({ feature, userId }, () => ...)`. O AiService lê esse contexto
 * e grava os tokens que o provedor devolveu em `ai_usage_events`. O contexto
 * atravessa as promessas (AsyncLocalStorage), então chamadas em paralelo,
 * como as 10 da correção de redação, ficam todas com a mesma função.
 *
 * O custo não é gravado: sai dos tokens e da tabela de preços na hora do
 * relatório. Assim, uma mudança de preço não exige reescrever o histórico.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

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
  ENEM_SKILLS: 'Habilidades do ENEM',
  EXAM_IMPORT: 'Importação de provas em PDF',
  QUESTION_GENERATION: 'Questões geradas pela LuminIA',
  QUESTION_ADAPTATION: 'Adaptação de questões',
  OTHER: 'Outras',
};

export interface AiUsageContext {
  feature: AiFeature;
  /** Quem provocou a chamada. Vazio em tarefas da plataforma (classificar o banco). */
  userId?: string | null;
}

const storage = new AsyncLocalStorage<AiUsageContext>();

/** Um contexto interno sem usuário herda o do externo (a função mais de dentro vale). */
export function withAiUsage<T>(context: AiUsageContext, run: () => Promise<T>): Promise<T> {
  const outer = storage.getStore();
  return storage.run({ ...context, userId: context.userId ?? outer?.userId ?? null }, run);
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
 * Preços conhecidos (US$/milhão), conferidos em 12/2026 em agregadores de
 * preço, não na página do Google. Sobrescreva com AI_MODEL_PRICES.
 */
export const DEFAULT_MODEL_PRICES: Record<string, ModelPrice> = {
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5, cachedInput: 0.03 },
};

/** AI_MODEL_PRICES = "gemini-3.5-flash-lite=0.30/2.50/0.03;gpt-4o-mini=0.15/0.60". */
export function parseModelPrices(raw: string | undefined): Record<string, ModelPrice> {
  const prices: Record<string, ModelPrice> = { ...DEFAULT_MODEL_PRICES };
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
 * "gemini-3.5-flash-lite". Modelos gratuitos do OpenRouter (":free") custam
 * zero. Sem preço conhecido: null (o relatório lista à parte).
 */
export function priceFor(model: string, prices: Record<string, ModelPrice>): ModelPrice | null {
  const name = model.toLowerCase();
  if (name.endsWith(':free')) return { input: 0, output: 0 };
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
