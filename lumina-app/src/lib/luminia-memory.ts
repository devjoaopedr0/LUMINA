/**
 * Conversa da LuminIA guardada na aba (sessionStorage), para não sumir ao
 * recarregar a página. Some ao fechar a aba e ao sair da conta. Imagens não
 * são guardadas (tamanho): fica só o texto e a indicação de que havia uma.
 */
export const MEMORY_PREFIX = 'lumina.luminia.chat.';
/** Mensagens guardadas; o servidor lê só as últimas 10. */
export const MEMORY_LIMIT = 40;

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  hadImage?: boolean;
}

export const memoryKey = (userId: string) => `${MEMORY_PREFIX}${userId}`;

export function serializeChat(messages: { id: string; role: 'user' | 'assistant'; content: string; image?: string }[]): string {
  const kept: StoredMessage[] = messages.slice(-MEMORY_LIMIT).map(({ id, role, content, image }) => ({ id, role, content: content.slice(0, 8000), ...(image ? { hadImage: true } : {}) }));
  return JSON.stringify(kept);
}

export function parseChat(raw: string | null): StoredMessage[] | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return null;
    const list = data.filter(
      (m): m is StoredMessage =>
        !!m && typeof m === 'object' && typeof (m as StoredMessage).id === 'string' && ((m as StoredMessage).role === 'user' || (m as StoredMessage).role === 'assistant') && typeof (m as StoredMessage).content === 'string',
    );
    return list.length ? list.slice(-MEMORY_LIMIT) : null;
  } catch {
    return null;
  }
}

/** Apaga as conversas guardadas nesta aba (ao sair da conta). */
export function forgetChats(storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | undefined = typeof sessionStorage === 'undefined' ? undefined : sessionStorage): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(MEMORY_PREFIX)) keys.push(key);
  }
  keys.forEach((key) => storage.removeItem(key));
}
