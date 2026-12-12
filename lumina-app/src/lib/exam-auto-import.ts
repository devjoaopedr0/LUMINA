/**
 * Etapas automáticas da importação de provas (docs/IMPORTACAO_PROVAS.md):
 * recortar as figuras, ler o gabarito e publicar o que não tem pendência.
 * Tudo pelos mesmos endpoints que a equipe usa à mão, com histórico.
 */
import { ApiError, apiExamBankStatus, apiGetQuestion, apiImportFigure, apiQuestionAssetUrl, apiReadAnswerKeyImages, importPagePath, refreshSession } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { cropRaster, refineFigureBox, transcribedLines, type Box, type TextItem } from '@/lib/auto-crop';
import { fileToRaster, rasterToJpeg } from '@/lib/doc-scanner-canvas';
import type { RasterImage } from '@/lib/doc-scanner';
import { answerKeyFromPdfText, type ImportQuestion, type ImportStatus } from '@/lib/exam-import';
import { openPdf, pageText, pageTextItems, renderPage, type OpenPdf } from '@/lib/pdf-pages';

/** Token atual: a importação inteira passa dos 15 minutos de validade do token. */
const fresh = (token: string) => getAccessToken() ?? token;

/** Espera entre tentativas quando a API pede calma (429): o limite é por minuto. */
const RATE_WAIT_MS = 20_000;

/**
 * A API aceita um número limitado de pedidos por minuto; uma prova inteira
 * passa disso. No 429, espera e tenta de novo, em vez de deixar a questão pela metade.
 */
export async function withRetry<T>(fn: () => Promise<T>, onWait?: (text: string) => void, tries = 5, waitMs = RATE_WAIT_MS): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      // 429: limite por minuto. 5xx: o banco demorou (transação desfeita), dá para repetir.
      const busy = e instanceof ApiError && (e.status === 429 || e.status >= 500);
      if (!busy || attempt >= tries) throw e;
      onWait?.(e.status === 429 ? 'Muitos pedidos seguidos: aguardando a API liberar…' : 'A API demorou a responder: tentando de novo…');
      await new Promise((resolve) => setTimeout(resolve, e.status === 429 ? waitMs : 3000));
    }
  }
}

async function pageRaster(token: string, paperId: string, pageNumber: number): Promise<RasterImage> {
  const path = importPagePath(paperId, pageNumber);
  // A imagem vem por fetch direto, sem a renovação automática da sessão.
  const url = await apiQuestionAssetUrl(fresh(token), path).catch(async (e) => {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    await refreshSession();
    return apiQuestionAssetUrl(fresh(token), path);
  });
  try {
    return await fileToRaster(await (await fetch(url)).blob(), 4000);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function questionText(token: string, questionId: string): Promise<string> {
  const q = await withRetry(() => apiGetQuestion(fresh(token), questionId, true));
  const all = [q, ...(q.parts ?? [])];
  return all.flatMap((p) => [p.stem, ...(p.alternatives ?? []).map((a) => a.text)]).join('\n');
}

export interface AutoCropResult {
  cropped: string[];
  /** Ficaram para a equipe: sem caixa ou com ajuste incerto. */
  manual: string[];
}

/**
 * Recorta sozinho as figuras pendentes. Com o PDF aberto, as linhas do texto
 * que as questões da página já transcreveram não entram no recorte.
 */
export async function autoCropFigures(opts: {
  token: string;
  paperId: string;
  status: ImportStatus;
  pdf?: OpenPdf | null;
  onProgress?: (text: string) => void;
  shouldStop?: () => boolean;
}): Promise<AutoCropResult> {
  const { token, paperId, status, pdf } = opts;
  const result: AutoCropResult = { cropped: [], manual: [] };
  // Toda figura com marcador no texto, mesmo a que a leitura não marcou como necessária.
  const pending = status.questions.flatMap((q) => q.figures.filter((f) => !f.done).map((f) => ({ q, f })));
  const rasters = new Map<number, RasterImage>();
  const items = new Map<number, TextItem[]>();
  const texts = new Map<string, string>();
  const textOf = async (q: ImportQuestion) => {
    if (!texts.has(q.questionId)) texts.set(q.questionId, await questionText(token, q.questionId).catch(() => ''));
    return texts.get(q.questionId) ?? '';
  };
  const label = (q: ImportQuestion, alternative?: string | null, index?: number) => `${q.number}${alternative ? ` (alternativa ${alternative})` : ` (figura ${index})`}`;

  for (const [i, { q, f }] of pending.entries()) {
    if (opts.shouldStop?.()) break;
    const name = label(q, f.alternative, f.index);
    if (!f.box) {
      result.manual.push(`${name}: a leitura não marcou onde está`);
      continue;
    }
    opts.onProgress?.(`Recortando as figuras (${i + 1} de ${pending.length})…`);
    try {
      if (!rasters.has(f.pageNumber)) rasters.set(f.pageNumber, await withRetry(() => pageRaster(token, paperId, f.pageNumber), opts.onProgress));
      if (pdf && !items.has(f.pageNumber)) items.set(f.pageNumber, await pageTextItems(pdf, f.pageNumber).catch(() => []));
      const raster = rasters.get(f.pageNumber)!;
      // Texto de todas as questões da página: o enunciado da vizinha também não é figura.
      const neighbours = status.questions.filter((o) => o.pageNumber === f.pageNumber || o.questionId === q.questionId);
      const known = (await Promise.all(neighbours.map(textOf))).join('\n');
      const pageItems = items.get(f.pageNumber) ?? [];
      const mask: Box[] = transcribedLines(pageItems, known, neighbours.map((o) => o.number));
      // Caixas das outras figuras da página: o recorte não invade a vizinha.
      const others = status.questions.flatMap((o) => o.figures.filter((g) => g.pageNumber === f.pageNumber && g.box && !(o.questionId === q.questionId && g.index === f.index)).map((g) => g.box!));
      const fit = refineFigureBox(raster, f.box, mask, { strict: Boolean(f.alternative), others });
      if (!fit.confident) {
        result.manual.push(`${name}: ${fit.reason ?? 'ajuste incerto'}`);
        continue;
      }
      const dataBase64 = rasterToJpeg(cropRaster(raster, fit.box), 2 * 1024 * 1024);
      await withRetry(() => apiImportFigure(fresh(token), paperId, q.number, { index: f.index, dataBase64, mimeType: 'image/jpeg', alt: f.description }), opts.onProgress);
      result.cropped.push(name);
    } catch (e) {
      result.manual.push(`${name}: ${e instanceof Error ? e.message : 'falhou'}`);
    }
  }
  return result;
}

/** Gabarito oficial a partir do arquivo: texto do PDF sem IA; se não der, a LuminIA lê as imagens. */
export async function answerKeyFromFile(token: string, paperId: string, file: File, numbers: number[]): Promise<{ answers: Record<string, string>; notes: string | null }> {
  const images: string[] = [];
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const doc = await openPdf(file);
    try {
      const pages = Math.min(3, doc.numPages);
      let text = '';
      for (let n = 1; n <= pages; n++) text += `${await pageText(doc, n)}\n`;
      const fromText = answerKeyFromPdfText(text, numbers);
      if (fromText) {
        return {
          answers: fromText.answers,
          notes:
            `Lido do texto do PDF, sem IA: ${Object.keys(fromText.answers).length} resposta(s).` +
            (fromText.ambiguous.length ? ` Com mais de uma resposta (confira e acrescente à mão): ${fromText.ambiguous.join(', ')}.` : ''),
        };
      }
      for (let n = 1; n <= pages; n++) images.push((await renderPage(doc, n)).dataUrl);
    } finally {
      await doc.close();
    }
  } else {
    images.push(rasterToJpeg(await fileToRaster(file, 1800), 1_000_000));
  }
  const result = await apiReadAnswerKeyImages(fresh(token), paperId, images);
  return {
    answers: Object.fromEntries(Object.entries(result.answers).map(([n, a]) => [n, a === 'ANULADA' ? 'X' : a])),
    notes: result.notes,
  };
}

/**
 * Sem pendência: resposta conferida, figuras recortadas, leitura sem aviso e
 * página sem texto de fora (a questão mantida numa releitura não leva o aviso
 * da página, por isso ele é olhado aqui).
 */
export function readyToPublish(q: ImportQuestion, pages: ImportStatus['pages'] = []): boolean {
  return (
    // Em revisão também: a publicação que parou no meio (rascunho → revisão → falhou) termina aqui.
    (q.status === 'DRAFT' || q.status === 'IN_REVIEW') &&
    !pages.some((p) => p.pageNumber === q.pageNumber && p.coverageWarning) &&
    (q.type !== 'MULTIPLE_CHOICE' || q.hasAnswer) &&
    q.answerStatus !== 'DISPUTED' &&
    !q.needsReview &&
    !q.figures.some((f) => !f.done)
  );
}

export interface PublishResult {
  published: number[];
  /** Foram para a revisão: a publicação pediu algo a mais. */
  inReview: { number: number; message: string }[];
}

/** Publica as prontas (rascunho → revisão → publicada); a que a API recusar fica em revisão. */
export async function publishReady(token: string, status: Pick<ImportStatus, 'questions' | 'pages'>, onProgress?: (text: string) => void): Promise<PublishResult> {
  const out: PublishResult = { published: [], inReview: [] };
  const ready = status.questions.filter((q) => readyToPublish(q, status.pages));
  for (const [i, q] of ready.entries()) {
    onProgress?.(`Publicando (${i + 1} de ${ready.length})…`);
    try {
      if (q.status === 'DRAFT') await withRetry(() => apiExamBankStatus(fresh(token), q.questionId, 'IN_REVIEW'), onProgress);
      await withRetry(() => apiExamBankStatus(fresh(token), q.questionId, 'PUBLISHED'), onProgress);
      out.published.push(q.number);
    } catch (e) {
      out.inReview.push({ number: q.number, message: e instanceof Error ? e.message : 'não publicou' });
    }
  }
  return out;
}
