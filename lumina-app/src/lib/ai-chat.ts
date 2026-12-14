import { getAccessToken } from "@/lib/auth";
import { createApiClient } from "@/lib/api-client-core";
import { clearTokens, getRefreshToken, setTokens } from "@/lib/auth";
import { API_SERVERLESS, API_URL } from "@/lib/config";
import { buildAiChatPayload, type AiChatMode } from "@/lib/ai-chat-payload";

export type { AiChatMode };

export interface AiChatMessage {
  id: string;
  role: "assistant" | "user";
  content: string;
  /** Imagem anexada pelo aluno (data URL), para mostrar na conversa. */
  image?: string;
  /** Recuperada da aba: havia imagem, mas ela não foi guardada. */
  hadImage?: boolean;
}

/** Evento que qualquer tela dispara para abrir a LuminIA já com uma
 * pergunta — ex.: "por que essa tarefa está no meu dia?" no cronograma. */
export const ASK_AI_EVENT = "lumina:ask-ai";

export interface AskAiDetail {
  message: string;
  scheduleTaskId?: string;
  questionId?: string;
  /** Abre a conversa no modo socrático em vez de pedir uma explicação direta. */
  socratic?: boolean;
}

export function askAi(detail: AskAiDetail): void {
  window.dispatchEvent(new CustomEvent<AskAiDetail>(ASK_AI_EVENT, { detail }));
}

export class AiChatNotConfiguredError extends Error {
  constructor() {
    super("A integração com a IA ainda não foi configurada.");
  }
}

/**
 * O LuminIA usava um `fetch` próprio apontando para `/api/ai/chat`, mas o
 * backend serve as rotas na raiz (`/ai/chat`) e o proxy do Vite repassava o
 * prefixo `/api` adiante — a chamada morria com 404 e o widget mostrava
 * "Não consegui responder agora". Aqui passamos a usar o mesmo cliente do
 * resto do app, que já resolve a base URL, renova o token expirado e limpa a
 * sessão quando o refresh também falha.
 */
const apiClient = createApiClient({
  baseUrl: API_URL,
  setTokens,
  getRefreshToken,
  clearTokens,
  fetch: (...args) => fetch(...args),
  chunkAboveBytes: API_SERVERLESS ? 3_500_000 : undefined,
});

/**
 * Ponto único de integração da LuminIA.
 * Chama o backend `POST /ai/chat`, que por sua vez chama o provedor
 * configurado (OpenRouter, OpenAI, Anthropic, Groq, ou mock).
 */
export async function sendAiChatMessage(
  message: string,
  history: AiChatMessage[],
  options: { scheduleTaskId?: string; questionId?: string; mode?: AiChatMode; image?: string } = {},
): Promise<string> {
  if (!message.trim()) throw new Error("Mensagem vazia.");
  if (message.length > 4000) throw new Error("Mensagem muito longa (máx. 4000 caracteres).");

  const token = getAccessToken();
  if (!token) throw new AiChatNotConfiguredError();

  const res = await apiClient.request<{ message: string }>("/ai/chat", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: buildAiChatPayload(message, history, options),
  });
  return res.message;
}
