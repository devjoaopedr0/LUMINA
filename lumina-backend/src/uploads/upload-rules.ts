/**
 * Envio em partes. A Vercel recusa corpos acima de 4,5 MB, então o app divide
 * o JSON grande (foto ou PDF em base64), envia as partes e chama a rota de
 * sempre com o cabeçalho `X-Upload-Id`. A API junta tudo antes de validar.
 */
export const UPLOAD_HEADER = 'x-upload-id';
export const PART_BYTES = 3_500_000;
/** Limite aceito por parte. */
export const MAX_PART_BYTES = PART_BYTES;
export const PART_PATH = /^\/uploads\/[0-9a-f-]{36}\/parts\/\d{1,2}\/?$/;
/** Tempo para terminar o envio; depois, as partes são apagadas. */
export const UPLOAD_TTL_MS = 30 * 60_000;
export const MAX_OPEN_UPLOADS = 2;
export const UPLOADS_PER_HOUR = 30;

export const partCount = (totalBytes: number) => Math.ceil(totalBytes / PART_BYTES);

/** Tamanho exato que a parte precisa ter. */
export function partSize(totalBytes: number, index: number): number {
  return Math.min(PART_BYTES, totalBytes - index * PART_BYTES);
}
