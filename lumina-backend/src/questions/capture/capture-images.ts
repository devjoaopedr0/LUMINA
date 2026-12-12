/**
 * Conferência das fotos da Captura Inteligente antes de guardar: tipo real
 * pelos bytes (não pela extensão), tamanho, resolução e integridade do
 * cabeçalho. Funções puras.
 */
import { createHash } from 'node:crypto';

export const CAPTURE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type CaptureMime = (typeof CAPTURE_MIME_TYPES)[number];

/** Cada página, já reduzida no aparelho, cabe numa requisição da Vercel. */
export const CAPTURE_MAX_BYTES = 3 * 1024 * 1024;
export const CAPTURE_MIN_BYTES = 2 * 1024;
/** Menor lado mínimo: abaixo disso o texto da prova não fica legível. */
export const CAPTURE_MIN_SIDE = 400;
export const CAPTURE_MAX_SIDE = 8000;

export class CaptureImageError extends Error {}

export interface CheckedImage {
  mimeType: CaptureMime;
  bytes: Buffer;
  width: number;
  height: number;
  sha256: string;
}

function pngSize(b: Buffer) {
  // Assinatura + bloco IHDR obrigatório logo em seguida.
  if (b.length < 24 || b.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function jpegSize(b: Buffer) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const length = b.readUInt16BE(i + 2);
    // SOF0–SOF15, menos DHT (C4), JPG (C8) e DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    if (length < 2) return null;
    i += 2 + length;
  }
  return null;
}

function webpSize(b: Buffer) {
  if (b.length < 30) return null;
  const chunk = b.toString('ascii', 12, 16);
  if (chunk === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

/** Tipo pelos primeiros bytes; null quando não é JPEG, PNG nem WebP. */
export function sniffImage(b: Buffer): CaptureMime | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * Decodifica o base64 (com ou sem prefixo data:) e confere tudo. A mensagem
 * do erro é mostrada ao aluno como está.
 */
export function checkCaptureImage(base64: string, declaredMime?: string, options: { minSide?: number } = {}): CheckedImage {
  const clean = base64.replace(/^data:[^;,]+;base64,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) throw new CaptureImageError('O arquivo enviado está corrompido. Tente de novo.');
  const bytes = Buffer.from(clean, 'base64');
  if (bytes.length < (options.minSide ? 64 : CAPTURE_MIN_BYTES)) throw new CaptureImageError('A imagem está vazia ou corrompida.');
  if (bytes.length > CAPTURE_MAX_BYTES) throw new CaptureImageError('A imagem passou de 3 MB. Tire a foto de novo ou escolha uma menor.');
  const mimeType = sniffImage(bytes);
  if (!mimeType) throw new CaptureImageError('Formato não aceito. Envie uma foto em JPG, PNG ou WEBP.');
  if (declaredMime && declaredMime !== mimeType && !(declaredMime === 'image/jpg' && mimeType === 'image/jpeg')) {
    throw new CaptureImageError('O tipo do arquivo não confere com o conteúdo. Envie a foto original.');
  }
  const size = mimeType === 'image/png' ? pngSize(bytes) : mimeType === 'image/jpeg' ? jpegSize(bytes) : webpSize(bytes);
  if (!size || !size.width || !size.height) throw new CaptureImageError('Não deu para abrir a imagem: o arquivo parece corrompido.');
  if (Math.max(size.width, size.height) > CAPTURE_MAX_SIDE) throw new CaptureImageError('A imagem é grande demais. Envie uma foto de até 8000 pixels.');
  if (Math.min(size.width, size.height) < (options.minSide ?? CAPTURE_MIN_SIDE)) {
    throw new CaptureImageError('A imagem tem resolução baixa e o texto não ficaria legível. Fotografe mais perto ou envie uma imagem maior.');
  }
  return { mimeType, bytes, width: size.width, height: size.height, sha256: createHash('sha256').update(bytes).digest('hex') };
}

export const extensionOf = (mime: CaptureMime) => (mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg');

/** Chave no armazenamento: separada por aluno, nunca com nome vindo do app. */
export function captureImageKey(userId: string, captureId: string, imageId: string, mime: CaptureMime): string {
  return `captures/${userId}/${captureId}/${imageId}.${extensionOf(mime)}`;
}
