import { useEffect, useMemo, useRef, useState } from 'react';
import { Crop, FileImage, Loader2, RotateCw, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CornerEditor } from '@/components/essays/CornerEditor';
import { apiQuestionAssetUrl } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { outputSize, rotate90, warpPerspective, type Quad, type RasterImage } from '@/lib/doc-scanner';
import { fileToRaster, rasterToCanvas, rasterToJpeg } from '@/lib/doc-scanner-canvas';
import { CAPTURE_ACCEPT_ATTR } from '@/lib/capture';
import { boxToQuad, type FigureBox } from '@/lib/exam-import';

/** Página autenticada → imagem em memória para recortar. */
async function loadRaster(path: string): Promise<RasterImage> {
  const url = await apiQuestionAssetUrl(getAccessToken() ?? '', path);
  try {
    const blob = await (await fetch(url)).blob();
    return await fileToRaster(blob);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const centerQuad = (img: RasterImage): Quad => {
  const mx = img.width * 0.2;
  const my = img.height * 0.2;
  return [
    { x: mx, y: my },
    { x: img.width - mx, y: my },
    { x: img.width - mx, y: img.height - my },
    { x: mx, y: img.height - my },
  ];
};

/**
 * Figura da questão (gráfico, mapa, tabela em imagem…): o aluno recorta da
 * foto da página ou escolhe outro arquivo. A LuminIA só descreve a figura;
 * quem recorta é o aluno, para nada ser inventado.
 */
export function FigureCropper({
  pages,
  onFigure,
  onClose,
  start,
  defaultAlt = '',
}: {
  pages: { path: string; label: string }[];
  onFigure: (jpegDataUrl: string, alt: string) => Promise<void> | void;
  onClose: () => void;
  /** Página e caixa sugeridas (importação de provas): o recorte já abre marcado. */
  start?: { page: number; box: FigureBox | null };
  defaultAlt?: string;
}) {
  const [page, setPage] = useState(start?.page ?? 0);
  const [raster, setRaster] = useState<RasterImage | null>(null);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [result, setResult] = useState<RasterImage | null>(null);
  const [alt, setAlt] = useState(defaultAlt);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!pages.length) return;
    let alive = true;
    setRaster(null);
    setResult(null);
    loadRaster(pages[page].path)
      .then((img) => {
        if (!alive) return;
        setRaster(img);
        setQuad(start?.box && page === start.page ? boxToQuad(start.box, img.width, img.height) : centerQuad(img));
      })
      .catch(() => alive && setError('Não foi possível abrir a foto da página.'));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a caixa sugerida vale só ao abrir
  }, [page, pages]);

  const resultUrl = useMemo(() => (result ? rasterToCanvas(result).toDataURL('image/jpeg', 0.85) : ''), [result]);

  function cut() {
    if (!raster || !quad) return;
    try {
      setResult(warpPerspective(raster, quad, outputSize(quad, 1600)));
      setError('');
    } catch {
      setError('Os cantos não formam uma área válida.');
    }
  }

  async function fromFile(file: File | undefined) {
    if (!file) return;
    try {
      setResult(await fileToRaster(file, 1600));
      setError('');
    } catch {
      setError('Não foi possível abrir a imagem.');
    }
  }

  async function save() {
    if (!result) return;
    setBusy(true);
    try {
      await onFigure(rasterToJpeg(result, 2 * 1024 * 1024), alt.trim());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível guardar a figura.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-label="Recortar figura" className="rounded-2xl border border-primary/30 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold">Recortar figura</p>
        <button type="button" onClick={onClose} className="rounded-full p-1.5 hover:bg-surface-card" aria-label="Fechar"><X className="h-4 w-4" /></button>
      </div>
      {error ? <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
      {result ? (
        <div>
          <img src={resultUrl} alt="Figura recortada" className="mx-auto block max-h-[50vh] rounded-xl border border-surface-line" />
          <label className="mt-3 block text-sm font-medium" htmlFor="figure-alt">Descrição da figura (para quem usa leitor de tela)</label>
          <input id="figure-alt" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={300} placeholder="Ex.: Gráfico da velocidade em função do tempo" className="mt-1 w-full rounded-xl border border-surface-line px-3 py-2 text-sm" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => void save()} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crop className="h-4 w-4" />}Usar figura</Button>
            <Button variant="ghost" size="sm" onClick={() => setResult((r) => (r ? rotate90(r) : r))}><RotateCw className="h-4 w-4" />Girar</Button>
            <Button variant="outline" onClick={() => setResult(null)}>Recortar de novo</Button>
          </div>
        </div>
      ) : (
        <div>
          {pages.length > 1 ? (
            <div className="mb-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Página">
              {pages.map((p, i) => (
                <button key={p.path} type="button" role="radio" aria-checked={page === i} onClick={() => setPage(i)} className={`rounded-full px-3 py-1 text-xs font-semibold ${page === i ? 'bg-graphite text-white' : 'bg-surface-card'}`}>{p.label}</button>
              ))}
            </div>
          ) : null}
          {pages.length ? (
            raster && quad ? (
              <>
                <p className="mb-2 text-sm text-graphite-600">Arraste os cantos em volta da figura.</p>
                <CornerEditor image={raster} quad={quad} onChange={setQuad} alt="Imagem de onde recortar a figura" />
              </>
            ) : (
              <p className="flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Abrindo a página…</p>
            )
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            {pages.length ? <Button onClick={cut} disabled={!raster}><Crop className="h-4 w-4" />Recortar</Button> : null}
            <Button variant="outline" onClick={() => fileRef.current?.click()}><FileImage className="h-4 w-4" />Usar outra imagem</Button>
            <input ref={fileRef} type="file" accept={CAPTURE_ACCEPT_ATTR} className="sr-only" aria-label="Escolher imagem da figura" onChange={(e) => { void fromFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </div>
      )}
    </div>
  );
}
