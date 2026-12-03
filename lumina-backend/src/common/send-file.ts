import type { Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const CHUNK = 256 * 1024;

/**
 * Envia o arquivo aos poucos. A Vercel limita a 4,5 MB as respostas prontas,
 * mas não as enviadas em partes. Por isso não há `Content-Length`.
 */
export async function sendFile(response: Response, bytes: Buffer): Promise<void> {
  function* chunks() {
    for (let at = 0; at < bytes.length; at += CHUNK) yield bytes.subarray(at, at + CHUNK);
  }
  // Se a pessoa fechar a página no meio, não há o que fazer.
  await pipeline(Readable.from(chunks()), response).catch(() => undefined);
}
