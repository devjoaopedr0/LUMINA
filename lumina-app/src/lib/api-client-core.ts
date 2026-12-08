export class ApiError extends Error {
  status: number;
  /** Corpo da resposta de erro, quando a API manda detalhes (ex.: duplicatas). */
  data: unknown;

  constructor(status: number, message: string, data: unknown = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

interface TokenResponse {
  accessToken: string;
  /** Só servidores antigos devolvem; o atual grava a sessão no cookie HttpOnly. */
  refreshToken?: string;
}

/**
 * Avisa a API que este app guarda a sessão no cookie HttpOnly: ela grava o
 * cookie e tira o refresh token das respostas. O cabeçalho também é a prova,
 * para a API, de que o pedido veio do app (proteção contra CSRF).
 */
export const REFRESH_MODE_HEADERS = { "X-Lumina-Refresh": "cookie" } as const;

interface ApiClientDependencies {
  baseUrl: string;
  /** Refresh token antigo (antes do cookie), para migrar; null depois. */
  getRefreshToken: () => string | null;
  setTokens: (accessToken: string, refreshToken?: string | null) => void;
  clearTokens: () => void;
  fetch: typeof globalThis.fetch;
  /** Corpos maiores que isto (em bytes) vão em partes; sem valor, vão inteiros. */
  chunkAboveBytes?: number;
}

interface UploadTicket {
  id: string;
  partBytes: number;
  parts: number;
}

type SessionExpiredListener = () => void;

/** Sessão recusada pelo servidor (expirada ou encerrada): aí sim o login acabou. */
export function isSessionRejected(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

type RefreshResult = { status: "ok"; accessToken: string } | { status: "invalid" } | { status: "unavailable" };

const AUTH_ENDPOINTS_WITHOUT_RETRY = new Set(["/auth/login", "/auth/register", "/auth/refresh"]);

export function createApiClient(dependencies: ApiClientDependencies) {
  const listeners = new Set<SessionExpiredListener>();
  let refreshInFlight: Promise<RefreshResult> | null = null;

  function onSessionExpired(listener: SessionExpiredListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function notifySessionExpired(): void {
    listeners.forEach((listener) => listener());
  }

  /**
   * Renova o token de acesso. Só a recusa do servidor (400, 401 ou 403) conta
   * como sessão inválida; queda de rede, demora ou erro 5xx são temporários e
   * não podem tirar o aluno da conta.
   */
  async function refreshAccessToken(): Promise<RefreshResult> {
    // A sessão vai no cookie (o navegador envia sozinho). O token antigo, se
    // ainda houver, vai no corpo uma última vez: a API o troca por cookie.
    const legacyToken = dependencies.getRefreshToken();

    try {
      const response = await dependencies.fetch(`${dependencies.baseUrl}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...REFRESH_MODE_HEADERS },
        body: JSON.stringify(legacyToken ? { refreshToken: legacyToken } : {}),
      });
      if (response.status === 400 || response.status === 401 || response.status === 403) return { status: "invalid" };
      if (!response.ok) return { status: "unavailable" };
      const text = await response.text();
      if (!text) return { status: "unavailable" };
      const data = JSON.parse(text) as TokenResponse;
      dependencies.setTokens(data.accessToken, data.refreshToken);
      return { status: "ok", accessToken: data.accessToken };
    } catch {
      return { status: "unavailable" };
    }
  }

  /**
   * A Vercel recusa corpos acima de 4,5 MB. O conteúdo vai em partes, e a rota
   * é chamada com o número do envio no lugar do corpo.
   */
  async function sendInParts(path: string, options: RequestInit, bytes: Uint8Array<ArrayBuffer>): Promise<RequestInit> {
    const headers = options.headers as Record<string, string>;
    const ticket = await request<UploadTicket>("/uploads", {
      method: "POST",
      headers,
      body: JSON.stringify({ target: path.split("?")[0], totalBytes: bytes.length }),
    });
    for (let index = 0; index < ticket.parts; index += 1) {
      const start = index * ticket.partBytes;
      await request<void>(`/uploads/${ticket.id}/parts/${index}`, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/octet-stream" },
        body: bytes.slice(start, start + ticket.partBytes),
        signal: options.signal,
      });
    }
    return { ...options, headers: { ...headers, "X-Upload-Id": ticket.id }, body: "{}" };
  }

  async function request<T>(path: string, options: RequestInit = {}, isRetry = false): Promise<T> {
    const limit = dependencies.chunkAboveBytes;
    // Cada caractere ocupa até 3 bytes: textos pequenos nem precisam ser medidos.
    if (limit && options.method === "POST" && typeof options.body === "string" && options.body.length * 3 > limit) {
      const bytes = new TextEncoder().encode(options.body);
      if (bytes.length > limit) return request<T>(path, await sendInParts(path, options, bytes));
    }

    const response = await dependencies.fetch(`${dependencies.baseUrl}${path}`, {
      // Em desenvolvimento o app e a API ficam em portas diferentes: sem
      // isto, o navegador não grava nem envia o cookie da sessão.
      credentials: "include",
      ...options,
      headers: { "Content-Type": "application/json", ...REFRESH_MODE_HEADERS, ...options.headers },
    });

    const authHeader = (options.headers as Record<string, string> | undefined)?.Authorization;
    if (response.status === 401 && !isRetry && authHeader && !AUTH_ENDPOINTS_WITHOUT_RETRY.has(path)) {
      const refreshed = await refreshSession();

      if (refreshed.status === "ok") {
        return request<T>(path, {
          ...options,
          headers: { ...options.headers, Authorization: `Bearer ${refreshed.accessToken}` },
        }, true);
      }

      if (refreshed.status === "unavailable") {
        // Mantém os tokens: na próxima tentativa a renovação deve funcionar.
        throw new ApiError(503, "Não foi possível falar com o servidor agora. Tente de novo em instantes.");
      }

      dependencies.clearTokens();
      notifySessionExpired();
      throw new ApiError(401, "Sua sessão expirou. Faça login novamente.");
    }

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      const message = Array.isArray(body?.message)
        ? body.message.join(" ")
        : (body?.message ?? "Não foi possível completar a operação.");
      throw new ApiError(response.status, message, body);
    }

    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return null as T;
    return JSON.parse(text) as T;
  }

  /** Renova agora (por exemplo, para migrar o token antigo para o cookie). */
  function refreshSession(): Promise<RefreshResult> {
    refreshInFlight ??= refreshAccessToken().finally(() => {
      refreshInFlight = null;
    });
    return refreshInFlight;
  }

  return { onSessionExpired, request, refreshSession };
}
