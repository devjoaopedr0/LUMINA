/**
 * Cabeçalhos de segurança do site e da plataforma. O Worker põe nas páginas que
 * ele responde; scripts/build-web.mjs grava os mesmos em dist-web/_headers, para
 * os arquivos que saem direto.
 */

/**
 * Em modo Report-Only: o navegador só avisa no console, sem bloquear nada.
 * Para passar a bloquear, troque o nome do cabeçalho em SECURITY_HEADERS.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  // WASM: leitura de PDF (pdfjs) e quadro branco. YouTube: player das videoaulas.
  "script-src 'self' 'wasm-unsafe-eval' https://www.youtube.com",
  // Estilos no próprio elemento: React, KaTeX e Excalidraw.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  // O quadro branco gera avisos de esm.sh: é o endereço reserva do Excalidraw. As
  // fontes saem da própria Lumina, então o bloqueio dele não muda nada.
  "font-src 'self' data: https://fonts.gstatic.com",
  // Fotos de perfil, miniaturas e figuras de questões vêm de endereços variados.
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  // blob: é o PDF da prova dentro da página.
  "frame-src 'self' blob: https://www.youtube-nocookie.com https://www.youtube.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

export const SECURITY_HEADERS = {
  // Um ano. Sem includeSubDomains: vale só para este domínio.
  'Strict-Transport-Security': 'max-age=31536000',
  'Content-Security-Policy-Report-Only': CONTENT_SECURITY_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

/** Conteúdo de dist-web/_headers (formato da Cloudflare). */
export function headersFile() {
  const all = Object.entries(SECURITY_HEADERS).map(([name, value]) => `  ${name}: ${value}`).join('\n');
  return `/*
${all}

/assets/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable

/plataforma/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
`;
}
