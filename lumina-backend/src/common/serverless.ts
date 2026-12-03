import { waitUntil } from '@vercel/functions';

/**
 * Na Vercel a API roda como função: pode haver várias instâncias ao mesmo
 * tempo, e cada uma pode parar logo depois da resposta. `api/index.js` liga
 * esta variável; no servidor normal ela não existe.
 */
export const isServerless = (): boolean => process.env.LUMINA_SERVERLESS === '1';

/**
 * Trabalho que continua depois da resposta. Na função, `waitUntil` a mantém
 * viva até terminar (dentro do tempo máximo dela). A tarefa trata os próprios erros.
 */
export function runInBackground(task: Promise<unknown>): void {
  const settled = task.then(() => undefined, () => undefined);
  if (isServerless()) waitUntil(settled);
}
