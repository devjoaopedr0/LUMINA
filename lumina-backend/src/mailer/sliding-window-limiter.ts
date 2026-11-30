/**
 * Limite por chave numa janela de tempo, em memória (uma instância da API,
 * como o limite global de requisições). Complementa o limite por IP: aqui
 * a chave é a conta, então trocar de IP não ajuda.
 */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  /** true = pode seguir (e conta esta vez). */
  allow(key: string, now = Date.now()): boolean {
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < this.windowMs);
    if (recent.length >= this.max) return false;
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) {
      for (const [other, times] of this.hits) if (now - times[times.length - 1] >= this.windowMs) this.hits.delete(other);
    }
    return true;
  }
}
