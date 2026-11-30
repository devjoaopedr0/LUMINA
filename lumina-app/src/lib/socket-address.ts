/**
 * Endereço do Socket.IO a partir do endereço da API. No Socket.IO, o que vem
 * depois do domínio é o nome do grupo de salas, e não uma pasta. Por isso,
 * com a API em `/api`, essa parte precisa ir em `path`.
 */
export function socketAddress(apiUrl: string, namespace: string, pageOrigin: string): { url: string; path: string } {
  const api = new URL(apiUrl, pageOrigin);
  return { url: api.origin + namespace, path: `${api.pathname.replace(/\/+$/, "")}/socket.io` };
}
