import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, FileImage, FolderOpen, Loader2, RotateCcw, RotateCw, Wand2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { CornerEditor } from '@/components/essays/CornerEditor';
import { detectDocument, enhanceDocument, outputSize, rotate90, warpPerspective, type EnhanceMode, type Quad, type RasterImage } from '@/lib/doc-scanner';
import { fileToRaster, MAX_OUTPUT_SIDE, nextFrame, rasterToCanvas, rasterToJpeg, videoToRaster } from '@/lib/doc-scanner-canvas';
import { CAPTURE_ACCEPT_ATTR, checkPickedFile, checkResolution } from '@/lib/capture';

type Step = 'choose' | 'camera' | 'corners' | 'preview';
type Filter = EnhanceMode | 'none';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'none', label: 'Original' },
  { value: 'color', label: 'Realçado' },
  { value: 'gray', label: 'Cinza' },
  { value: 'bw', label: 'Preto e branco' },
];

const fullQuad = (img: RasterImage): Quad => [
  { x: 0, y: 0 },
  { x: img.width, y: 0 },
  { x: img.width, y: img.height },
  { x: 0, y: img.height },
];

/**
 * Uma página da captura: câmera, galeria ou arquivo → cantos (recorte) →
 * girar e filtro → JPEG pronto para enviar. Tudo acontece no aparelho.
 */
export function CaptureShooter({ pageNumber, pagesSoFar, onPage, onCancel }: { pageNumber: number; pagesSoFar: number; onPage: (jpegDataUrl: string) => Promise<void> | void; onCancel?: () => void }) {
  const [step, setStep] = useState<Step>('choose');
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');
  const [photo, setPhoto] = useState<RasterImage | null>(null);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [autoFound, setAutoFound] = useState(true);
  const [flat, setFlat] = useState<RasterImage | null>(null);
  const [filter, setFilter] = useState<Filter>('none');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraInput = useRef<HTMLInputElement | null>(null);
  const galleryInput = useRef<HTMLInputElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);
  useEffect(() => stopCamera, [stopCamera]);

  function restart() {
    stopCamera();
    setPhoto(null);
    setQuad(null);
    setFlat(null);
    setFilter('none');
    setStep('choose');
  }

  async function openCamera() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      // Sem acesso direto (navegador antigo ou página sem HTTPS): o seletor do celular abre a câmera.
      cameraInput.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } }, audio: false });
      streamRef.current = stream;
      setStep('camera');
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setError('Não foi possível abrir a câmera (permissão negada ou câmera em uso). Use a galeria ou um arquivo.');
    }
  }

  async function loadPhoto(raster: RasterImage) {
    const problem = checkResolution(raster.width, raster.height);
    if (problem) {
      setError(problem);
      setStep('choose');
      return;
    }
    setWorking('Procurando a folha na foto…');
    await nextFrame();
    const detection = detectDocument(raster);
    setPhoto(raster);
    // Questão impressa costuma ser um pedaço da folha: sem achar a borda com segurança, começa com a foto inteira.
    setQuad(detection.found ? detection.quad : fullQuad(raster));
    setAutoFound(detection.found);
    setWorking('');
    setStep('corners');
  }

  async function takePicture() {
    if (!videoRef.current) return;
    try {
      const raster = videoToRaster(videoRef.current);
      stopCamera();
      await loadPhoto(raster);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível capturar a foto.');
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError('');
    const problem = checkPickedFile(file, pagesSoFar);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      setWorking('Abrindo a foto…');
      await loadPhoto(await fileToRaster(file));
    } catch {
      setWorking('');
      setError('Não foi possível abrir a imagem: o arquivo parece corrompido ou num formato que este aparelho não lê.');
    }
  }

  async function crop() {
    if (!photo || !quad) return;
    setWorking('Endireitando a página…');
    await nextFrame();
    try {
      const out = warpPerspective(photo, quad, outputSize(quad, MAX_OUTPUT_SIDE));
      const problem = checkResolution(out.width, out.height);
      if (problem) {
        setError('O recorte ficou pequeno demais para o texto ficar legível. Pegue uma área maior ou fotografe mais perto.');
        return;
      }
      setError('');
      setFlat(out);
      setStep('preview');
    } catch {
      setError('Os cantos não formam uma área válida. Ajuste e tente de novo.');
    } finally {
      setWorking('');
    }
  }

  const finalImage = useMemo(() => (flat ? (filter === 'none' ? flat : enhanceDocument(flat, filter)) : null), [flat, filter]);
  const previewUrl = useMemo(() => (finalImage ? rasterToCanvas(finalImage).toDataURL('image/jpeg', 0.85) : ''), [finalImage]);

  async function confirm() {
    if (!finalImage) return;
    setWorking('Enviando a página…');
    try {
      await onPage(rasterToJpeg(finalImage));
      restart();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível enviar a página.');
    } finally {
      setWorking('');
    }
  }

  return (
    <div className="rounded-2xl border border-surface-line bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Página {pageNumber}</p>
        {onCancel ? (
          <button type="button" onClick={() => { stopCamera(); onCancel(); }} className="rounded-full p-1.5 text-graphite-500 hover:bg-surface-card" aria-label="Cancelar esta página">
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
      {working ? <p role="status" className="mb-3 flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />{working}</p> : null}

      {step === 'choose' ? (
        <div>
          <ul className="mb-4 space-y-1 text-sm text-graphite-500">
            <li>• Enquadre a questão inteira: enunciado, textos de apoio, figuras e todas as alternativas.</li>
            <li>• Luz boa, sem sombra e sem reflexo. Se a questão continua em outra página, adicione depois.</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void openCamera()}><Camera className="h-4 w-4" />Câmera</Button>
            <Button variant="outline" onClick={() => galleryInput.current?.click()}><FileImage className="h-4 w-4" />Galeria</Button>
            <Button variant="outline" onClick={() => fileInput.current?.click()}><FolderOpen className="h-4 w-4" />Arquivo</Button>
          </div>
          <p className="mt-2 text-xs text-graphite-400">JPG, JPEG, PNG ou WEBP.</p>
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Fotografar com a câmera do aparelho" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={galleryInput} type="file" accept="image/*" className="sr-only" aria-label="Escolher da galeria" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={fileInput} type="file" accept={CAPTURE_ACCEPT_ATTR} className="sr-only" aria-label="Escolher arquivo de imagem" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      ) : null}

      {step === 'camera' ? (
        <div>
          <div className="relative mx-auto max-w-xl overflow-hidden rounded-xl bg-black">
            <video ref={videoRef} playsInline muted className="block w-full" aria-label="Visualização da câmera" />
            <div className="pointer-events-none absolute inset-[5%] rounded-lg border-2 border-dashed border-primary/80" aria-hidden="true" />
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button onClick={() => void takePicture()}><Camera className="h-4 w-4" />Tirar foto</Button>
            <Button variant="outline" onClick={restart}>Cancelar</Button>
          </div>
        </div>
      ) : null}

      {step === 'corners' && photo && quad ? (
        <div>
          <p className="mb-2 text-sm text-graphite-600">
            {autoFound ? 'Achamos a folha. Arraste os cantos para deixar só a questão.' : 'Arraste os quatro cantos para deixar só a questão (ou use a foto inteira).'}
          </p>
          <CornerEditor image={photo} quad={quad} onChange={setQuad} alt="Foto da questão" />
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button onClick={() => void crop()} disabled={Boolean(working)}><Wand2 className="h-4 w-4" />Recortar</Button>
            <Button variant="outline" onClick={() => setQuad(fullQuad(photo))}>Foto inteira</Button>
            <Button variant="ghost" onClick={restart}><RotateCcw className="h-4 w-4" />Refazer</Button>
          </div>
        </div>
      ) : null}

      {step === 'preview' && finalImage ? (
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Filtro da imagem">
            {FILTERS.map((f) => (
              <button key={f.value} type="button" role="radio" aria-checked={filter === f.value} onClick={() => setFilter(f.value)} className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f.value ? 'bg-graphite text-white' : 'bg-surface-card text-graphite'}`}>
                {f.label}
              </button>
            ))}
            <Button variant="ghost" size="sm" onClick={() => setFlat((f) => (f ? rotate90(f, false) : f))} aria-label="Girar para a esquerda"><RotateCcw className="h-4 w-4" /></Button>
            <Button variant="ghost" size="sm" onClick={() => setFlat((f) => (f ? rotate90(f) : f))} aria-label="Girar para a direita"><RotateCw className="h-4 w-4" /></Button>
          </div>
          <img src={previewUrl} alt={`Página ${pageNumber} recortada`} className="mx-auto block max-h-[65vh] rounded-xl border border-surface-line" />
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button onClick={() => void confirm()} disabled={Boolean(working)}><Check className="h-4 w-4" />Usar esta página</Button>
            <Button variant="outline" onClick={() => setStep('corners')}>Ajustar recorte</Button>
            <Button variant="ghost" onClick={restart}><RotateCcw className="h-4 w-4" />Refazer</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
