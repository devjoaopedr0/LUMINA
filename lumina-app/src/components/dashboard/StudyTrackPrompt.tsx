import { useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { StudyTrackPicker } from '@/components/StudyTrackPicker';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/lib/api';
import type { StudyTrack } from '@/lib/study-tracks';

/**
 * Para quem entrou sem escolher a trilha (cadastro pelo Google ou conta
 * antiga): a mesma pergunta do cadastro, no topo do painel, até responder.
 */
export function StudyTrackPrompt() {
  const { updateProfile } = useAuth();
  const [track, setTrack] = useState<StudyTrack | null>(null);
  const [other, setOther] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!track || saving) return;
    setSaving(true);
    setError('');
    try {
      await updateProfile({ studyTrack: track, studyTrackOther: track === 'OUTRO' ? other.trim() || null : null });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível salvar agora. Tente de novo.');
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="trilha-titulo" className="mt-6 rounded-2xl border border-primary/40 bg-white p-5 shadow-sm">
      <h2 id="trilha-titulo" className="text-lg font-semibold text-graphite">Escolha sua trilha</h2>
      <p className="mt-1 mb-4 text-sm text-graphite-500">Assim o banco de questões e o plano começam pela prova que você quer fazer.</p>
      <StudyTrackPicker idPrefix="painel" compact value={track} other={other} onChange={setTrack} onOtherChange={setOther} />
      {error ? <p role="alert" className="mt-3 text-sm text-red-700">{error}</p> : null}
      <Button className="mt-4" disabled={!track || saving} onClick={() => void save()}>
        {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}Salvar trilha
      </Button>
    </section>
  );
}
