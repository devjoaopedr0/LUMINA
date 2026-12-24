import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, PenLine, PlayCircle, Trash2, X } from 'lucide-react';
import { QuestionResolution } from '@/components/QuestionResolution';
import { WhiteboardPanel } from '@/components/whiteboard/WhiteboardPanel';
import { VideoStudy } from '@/components/whiteboard/VideoStudy';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { apiDeleteWhiteboard, apiGetQuestion, apiWhiteboards, type Question } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { noteFilters, noteSubtitle, type NoteFilter, type WhiteboardSummary } from '@/lib/whiteboards';

import { ParentStem, QuestionStem } from "@/components/question/QuestionStem";
const FILTER_LABEL: Record<NoteFilter, string> = { ALL: 'Todas', QUESTION: 'Questões', VIDEO: 'Videoaulas' };

/** A questão de novo, com o quadro dela ao lado: dá para refazer e rever o raciocínio. */
function QuestionNote({ note, onClose }: { note: WhiteboardSummary; onClose: () => void }) {
  const [question, setQuestion] = useState<Question | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    apiGetQuestion(getAccessToken() ?? '', note.questionId ?? '')
      .then((q) => alive && setQuestion(q))
      .catch(() => alive && setError('Não foi possível abrir a questão desta anotação.'));
    return () => { alive = false; };
  }, [note.questionId]);

  return (
    <div role="dialog" aria-modal="true" aria-label={note.title} className="fixed inset-0 z-50 overflow-y-auto bg-surface-card p-3 sm:p-5">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary-700">Questão com quadro</p>
            <h2 className="truncate text-lg font-bold">{note.title}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-white p-2 shadow-sm hover:bg-surface-line" aria-label="Fechar a anotação"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="bg-white">
            {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : !question ? <p role="status" className="text-sm text-graphite-500">Carregando a questão…</p> : (
              <>
                <p className="text-xs font-semibold text-graphite-400">{question.subject} · {question.topic}</p>
                <ParentStem question={question} />
                <QuestionStem className="mt-2" questionId={question.id} stem={question.stem} assets={question.assets} alternatives={question.alternatives} />
                <QuestionResolution questionId={question.id} alternatives={question.alternatives} explanation={question.explanation} type={question.type} format={question.format} allowSimilarQuestion={false} />
              </>
            )}
          </Card>
          <WhiteboardPanel target={{ kind: 'QUESTION', questionId: note.questionId ?? '' }} meta={{ title: note.title, topicId: note.topicId ?? undefined }} height="min(70vh, 720px)" />
        </div>
      </div>
    </div>
  );
}

/**
 * Minhas anotações: todos os quadros do aluno, das questões e das videoaulas,
 * para consultar depois. Cada quadro é só do aluno que o criou.
 */
export function WhiteboardNotesPage() {
  const [notes, setNotes] = useState<WhiteboardSummary[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<NoteFilter>('ALL');
  const [open, setOpen] = useState<WhiteboardSummary | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(() => {
    apiWhiteboards(getAccessToken() ?? '')
      .then((list) => { setNotes(list); setError(''); })
      .catch(() => setError('Não foi possível carregar as suas anotações.'));
  }, []);
  useEffect(load, [load]);

  const remove = async (note: WhiteboardSummary) => {
    if (!window.confirm(`Apagar a anotação "${note.title}"? O desenho não poderá ser recuperado.`)) return;
    setDeleting(note.id);
    try {
      await apiDeleteWhiteboard(getAccessToken() ?? '', note.id);
      setNotes((list) => list?.filter((n) => n.id !== note.id) ?? null);
    } catch {
      setError('Não foi possível apagar a anotação. Tente de novo.');
    } finally {
      setDeleting(null);
    }
  };

  const close = () => { setOpen(null); load(); };
  if (open?.kind === 'VIDEO' && open.videoId) return <VideoStudy videoId={open.videoId} title={open.title} topicId={open.topicId ?? undefined} onClose={close} />;

  const visible = notes ? noteFilters(notes, filter) : [];

  return (
    <main className="min-h-screen bg-surface-card px-5 py-8 text-graphite sm:px-8">
      {open?.kind === 'QUESTION' ? <QuestionNote note={open} onClose={close} /> : null}
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-1 text-sm font-semibold text-graphite-500 hover:text-graphite"><ArrowLeft className="h-4 w-4" />Voltar ao painel</Link>
        <h1 className="mt-4 text-2xl font-bold">Minhas anotações</h1>
        <p className="mt-1 text-sm text-graphite-500">
          Os quadros que você fez nas questões e nas videoaulas. Para começar um, use o botão "Quadro" ao resolver uma questão ou abra uma videoaula.
        </p>

        <div className="mt-5 flex gap-2" role="group" aria-label="Filtrar anotações">
          {(Object.keys(FILTER_LABEL) as NoteFilter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`rounded-full px-3 py-1 text-sm font-semibold ${filter === f ? 'bg-primary text-white' : 'bg-white text-graphite-600 hover:bg-surface-line'}`}>
              {FILTER_LABEL[f]}
            </button>
          ))}
        </div>

        {error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : null}
        {!notes && !error ? <p role="status" className="mt-6 text-sm text-graphite-500">Carregando…</p> : null}
        {notes && !visible.length ? <Card className="mt-6 bg-white text-sm text-graphite-500">Nenhuma anotação {filter === 'ALL' ? 'ainda' : 'neste filtro'}.</Card> : null}

        <ul className="mt-5 grid gap-3 sm:grid-cols-2">
          {visible.map((note) => (
            <li key={note.id}>
              <Card className="flex h-full flex-col gap-2 bg-white">
                <div className="flex items-start gap-2">
                  {note.kind === 'VIDEO' ? <PlayCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" aria-hidden /> : <PenLine className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" aria-hidden />}
                  <div className="min-w-0">
                    <p className="font-semibold">{note.title}</p>
                    <p className="text-xs text-graphite-500">{noteSubtitle(note)}</p>
                  </div>
                </div>
                <div className="mt-auto flex gap-2 pt-2">
                  <Button size="sm" onClick={() => setOpen(note)}>Abrir</Button>
                  <Button size="sm" variant="ghost" disabled={deleting === note.id} onClick={() => void remove(note)} aria-label={`Apagar a anotação ${note.title}`}>
                    <Trash2 className="h-4 w-4" />Apagar
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
