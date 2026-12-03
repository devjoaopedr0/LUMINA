export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface TokenResponse {
  accessToken: string;
  refreshToken: string;
}

interface ApiClientDependencies {
  baseUrl: string;
  getRefreshToken: () => string | null;
  setTokens: (accessToken: string, refreshToken: string) => void;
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

const AUTH_ENDPOINTS_WITHOUT_RETRY = new Set(["/auth/login", "/auth/register", "/auth/refresh"]);

export function createApiClient(dependencies: ApiClientDependencies) {
  const listeners = new Set<SessionExpiredListener>();
  let refreshInFlight: Promise<string | null> | null = null;

  function onSessionExpired(listener: SessionExpiredListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function notifySessionExpired(): void {
    listeners.forEach((listener) => listener());
  }

  async function refreshAccessToken(): Promise<string | null> {
    const refreshToken = dependencies.getRefreshToken();
    if (!refreshToken) return null;

    try {
      const response = await dependencies.fetch(`${dependencies.baseUrl}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) return null;
      const text = await response.text();
      if (!text) return null;
      const data = JSON.parse(text) as TokenResponse;
      dependencies.setTokens(data.accessToken, data.refreshToken);
      return data.accessToken;
    } catch {
      return null;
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
      ...options,
      headers: { "Content-Type": "application/json", ...options.headers },
    });

    const authHeader = (options.headers as Record<string, string> | undefined)?.Authorization;
    if (response.status === 401 && !isRetry && authHeader && !AUTH_ENDPOINTS_WITHOUT_RETRY.has(path)) {
      refreshInFlight ??= refreshAccessToken().finally(() => {
        refreshInFlight = null;
      });
      const newAccessToken = await refreshInFlight;

      if (newAccessToken) {
        return request<T>(path, {
          ...options,
          headers: { ...options.headers, Authorization: `Bearer ${newAccessToken}` },
        }, true);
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
      throw new ApiError(response.status, message);
    }

    if (response.status === 204) return undefined as T;
    const text = await response.text();
    if (!text) return null as T;
    return JSON.parse(text) as T;
  }

  return { onSessionExpired, request };
}
