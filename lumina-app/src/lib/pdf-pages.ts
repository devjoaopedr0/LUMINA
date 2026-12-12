/**
 * PDF da prova → imagem e texto de cada página, no navegador (pdfjs). O PDF
 * não vai para a API: só as páginas, uma por vez (docs/IMPORTACAO_PROVAS.md).
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

/** Largura da imagem da página: legível para a IA e abaixo do limite de envio. */
const PAGE_WIDTH = 1400;
const JPEG_QUALITY = 0.8;
export const MAX_PDF_BYTES = 80 * 1024 * 1024;
/** Decodificadores de JPEG 2000 e JBIG2 (vite.config.ts): sem eles, essas imagens saem em branco. */
const WASM_URL = import.meta.env.DEV ? '/node_modules/pdfjs-dist/wasm/' : '/pdfjs/wasm/';

let loader: Promise<typeof import('pdfjs-dist')> | null = null;

/** O pdfjs é grande: carrega só quando alguém importa uma prova. */
function pdfjs() {
  loader ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return loader;
}

export interface OpenPdf {
  doc: PDFDocumentProxy;
  numPages: number;
  /** Libera a memória e o worker do PDF. */
  close: () => Promise<void>;
}

export async function openPdf(file: File): Promise<OpenPdf> {
  if (file.size > MAX_PDF_BYTES) throw new Error('O PDF passa de 80 MB.');
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: WASM_URL });
  try {
    const doc = await task.promise;
    return { doc, numPages: doc.numPages, close: () => task.destroy() };
  } catch (error) {
    void task.destroy();
    const name = (error as { name?: string }).name;
    if (name === 'PasswordException') throw new Error('O PDF está protegido por senha.');
    throw new Error('Não foi possível abrir o PDF. Confira se o arquivo é a prova em PDF.');
  }
}

export interface RenderedPage {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
  text: string;
}

export async function renderPage(pdf: OpenPdf, pageNumber: number): Promise<RenderedPage> {
  const page = await pdf.doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: PAGE_WIDTH / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('O navegador não conseguiu desenhar a página.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  const text = await textOf(page);
  page.cleanup();
  return { pageNumber, dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY), width: canvas.width, height: canvas.height, text };
}

/** Só o texto da página, sem desenhar (gabarito em PDF, por exemplo). */
export async function pageText(pdf: OpenPdf, pageNumber: number): Promise<string> {
  const page = await pdf.doc.getPage(pageNumber);
  const text = await textOf(page);
  page.cleanup();
  return text;
}

async function textOf(page: Awaited<ReturnType<OpenPdf['doc']['getPage']>>): Promise<string> {
  const content = await page.getTextContent();
  return content.items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '')).join('').replace(/[ \t]+\n/g, '\n').trim();
}

/**
 * Trechos de texto da página com a posição (frações da página): o recorte
 * automático usa para não levar junto as linhas que a questão já transcreveu.
 */
export async function pageTextItems(pdf: OpenPdf, pageNumber: number): Promise<{ text: string; box: { x: number; y: number; width: number; height: number } }[]> {
  const page = await pdf.doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  page.cleanup();
  const out: { text: string; box: { x: number; y: number; width: number; height: number } }[] = [];
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const [, , c, d, e, f] = item.transform as number[];
    const size = Math.hypot(c, d) || item.height;
    const [vx, vy] = viewport.convertToViewportPoint(e, f);
    // Da linha de base para cima a altura da fonte; um pouco abaixo para as descendentes.
    out.push({ text: item.str, box: { x: vx / viewport.width, y: (vy - size) / viewport.height, width: item.width / viewport.width, height: (size * 1.25) / viewport.height } });
  }
  return out;
}
