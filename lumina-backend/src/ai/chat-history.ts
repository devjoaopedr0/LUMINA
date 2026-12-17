/**
 * Histórico da conversa como o modelo deve ver (B13).
 *
 * Versões do app até 12/2026 mandavam o histórico já com a mensagem atual.
 * Com isso a pergunta ia duas vezes ao modelo e o modo socrático, que conta
 * as falas anteriores do aluno, pulava a etapa de diagnóstico. Aqui a
 * mensagem atual sai do fim do histórico, se estiver lá, e só as últimas
 * mensagens seguem (o modelo lê no máximo HISTORY_TURNS).
 */
export const HISTORY_TURNS = 10;

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export function priorHistory<T extends ChatTurn>(history: T[] | undefined, message: ChatTurn): T[] {
  const list = [...(history ?? [])];
  const last = list[list.length - 1];
  const current = message.content.trim();
  // A mensagem com imagem chega com uma nota acrescentada ao texto.
  if (last && last.role === 'user' && current && last.content.trim().startsWith(current)) list.pop();
  return list.slice(-HISTORY_TURNS);
}
