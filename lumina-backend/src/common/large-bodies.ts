/**
 * Rotas que aceitam corpo maior que o padrão (100 kB), por causa de fotos e
 * PDFs em base64. A lista vale para o envio direto e para o envio em partes.
 */
export const LARGE_BODY_ROUTES: ReadonlyArray<{ pattern: RegExp; maxMb: number }> = [
  // Foto da redação: até 2 páginas de 3 MB.
  { pattern: /^\/essay-scans\/?$/, maxMb: 9 },
  // Cartão-resposta: PDF com as folhas (até 25 MB → ~34 MB em base64).
  { pattern: /^\/answer-sheets\/scan\/?$/, maxMb: 36 },
  // Cartão do Gabarito Inteligente: PDF de uma página (~1–3 MB).
  { pattern: /^\/answer-keys\/[0-9a-f-]+\/read-sheet\/?$/, maxMb: 8 },
  // PDF para gerar flashcards: até 8 MB. Lido em memória, sem guardar.
  { pattern: /^\/flashcards\/generate\/from-pdf\/?$/, maxMb: 16 },
  // Foto no scanner de questões: até 3 MB.
  { pattern: /^\/simulations\/question-scans\/upload\/[0-9a-f-]+\/complete\/?$/, maxMb: 5 },
  // Material da turma: PDF até 15 MB.
  { pattern: /^\/materials\/?$/, maxMb: 22 },
  // Chat da LuminIA com foto (já reduzida no app).
  { pattern: /^\/ai\/chat\/?$/, maxMb: 6 },
  // Banco Multibancas: imagem do enunciado (até 2 MB).
  { pattern: /^\/exam-bank\/questions\/[0-9a-f-]+\/assets\/?$/, maxMb: 4 },
  // Importação de prova: uma página por envio (JPEG até ~3 MB em base64 + texto),
  // figura recortada e até 3 imagens do gabarito (1,3 MB cada).
  { pattern: /^\/exam-bank\/papers\/[0-9a-f-]+\/pages\/\d+\/?$/, maxMb: 5 },
  { pattern: /^\/exam-bank\/papers\/[0-9a-f-]+\/questions\/\d+\/figures\/?$/, maxMb: 4 },
  { pattern: /^\/exam-bank\/papers\/[0-9a-f-]+\/answer-key\/read\/?$/, maxMb: 5 },
  // Captura Inteligente: uma página por envio (até 3 MB), figura recortada e imagem de resolução.
  { pattern: /^\/question-captures\/[0-9a-f-]+\/images\/?$/, maxMb: 5 },
  { pattern: /^\/my-questions\/[0-9a-f-]+\/figures\/?$/, maxMb: 5 },
  { pattern: /^\/questions\/[0-9a-f-]+\/solutions\/[0-9a-f-]+\/images\/?$/, maxMb: 5 },
];

export const MAX_LARGE_BODY_BYTES = Math.max(...LARGE_BODY_ROUTES.map((route) => route.maxMb)) * 1024 * 1024;

/** Limite em bytes da rota, ou null se ela não aceita corpo grande. */
export function largeBodyLimit(path: string): number | null {
  const route = LARGE_BODY_ROUTES.find(({ pattern }) => pattern.test(path));
  return route ? route.maxMb * 1024 * 1024 : null;
}
