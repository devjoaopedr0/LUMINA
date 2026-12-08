import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ApiError, apiExamTrends, apiGenerateQuestions } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import type { BankBoard } from '@/lib/exam-bank';
import { MAX_GENERATED, type GenerationResult, type Trends } from '@/lib/exam-import';

const input = 'rounded-xl border border-surface-line bg-white px-3 py-2 text-sm';
const DIFFICULTIES = [
  { value: '', label: 'Variada' },
  { value: 'FACIL', label: 'Fácil' },
  { value: 'MEDIA', label: 'Média' },
  { value: 'DIFICIL', label: 'Difícil' },
] as const;

/**
 * Questões autorais geradas pela LuminIA no estilo de um exame
 * (docs/IMPORTACAO_PROVAS.md). Os assuntos mais cobrados vêm das provas
 * importadas. A questão gerada é nova, nunca "previsão" nem oficial, e é
 * publicada direto só se passar nas conferências automáticas.
 */
export function QuestionGenerator({ boards, onChanged }: { boards: BankBoard[]; onChanged: () => void }) {
  const token = getAccessToken() ?? '';
  const series = useMemo(() => boards.flatMap((b) => b.series.map((s) => ({ ...s, board: b.shortName }))), [boards]);
  const [seriesId, setSeriesId] = useState('');
  const [years, setYears] = useState(5);
  const [trends, setTrends] = useState<Trends | null>(null);
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<'' | 'FACIL' | 'MEDIA' | 'DIFICIL'>('');
  const [count, setCount] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<GenerationResult | null>(null);

  useEffect(() => {
    if (!seriesId) return setTrends(null);
    let alive = true;
    setTrends(null);
    apiExamTrends(token, seriesId, years)
      .then((t) => alive && setTrends(t))
      .catch((e) => alive && setError(e instanceof ApiError ? e.message : 'Não foi possível carregar os assuntos.'));
    return () => {
      alive = false;
    };
  }, [seriesId, years, token]);

  async function generate() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await apiGenerateQuestions(token, { seriesId, subject: subject.trim(), topic: topic.trim() || undefined, difficulty: difficulty || undefined, count }));
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'A geração falhou. Tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="bg-white">
        <h2 className="flex items-center gap-2 font-bold"><Sparkles className="h-5 w-5 text-primary-700" />Questões geradas pela LuminIA</h2>
        <p className="mt-1 text-sm text-graphite-500">
          A LuminIA cria questões novas no estilo do exame, a partir dos assuntos mais cobrados nas provas importadas. As provas reais servem só de referência: nada é copiado. A questão aparece para o aluno como “Gerada pela LuminIA · estilo …”, nunca como prova oficial ou previsão.
          Ela é publicada direto quando passa nas conferências: outra leitura da IA resolve a questão sem o gabarito e precisa chegar à mesma resposta, e o texto não pode ser parecido com o de uma questão real.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <select className={input} value={seriesId} onChange={(e) => { setSeriesId(e.target.value); setSubject(''); setTopic(''); setResult(null); }} aria-label="Exame">
            <option value="">Escolha o exame</option>
            {series.map((s) => <option key={s.id} value={s.id}>{s.examName} ({s.board})</option>)}
          </select>
          <select className={input} value={years} onChange={(e) => setYears(Number(e.target.value))} aria-label="Período">
            {[3, 5, 10].map((y) => <option key={y} value={y}>Últimos {y} anos</option>)}
          </select>
        </div>
      </Card>

      {seriesId ? (
        <Card className="bg-white">
          <h3 className="font-bold">Assuntos mais cobrados</h3>
          {!trends ? (
            <p role="status" className="mt-2 flex items-center gap-2 text-sm text-graphite-500"><Loader2 className="h-4 w-4 animate-spin" />Contando…</p>
          ) : !trends.total ? (
            <p className="mt-2 text-sm text-graphite-500">Ainda não há provas oficiais deste exame no banco desde {trends.since}. Importe as provas em PDF (Bancas e provas → caderno → Importar PDF) para a contagem aparecer. Dá para gerar assim mesmo, escolhendo a disciplina.</p>
          ) : (
            <>
              <p className="mt-1 text-xs text-graphite-500">{trends.total} questões oficiais de {trends.years.join(', ')}. Clique num assunto para gerar questões dele.</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {trends.subjects.slice(0, 12).map((s) => (
                  <div key={s.subject}>
                    <p className="text-sm font-semibold">{s.subject} <span className="font-normal text-graphite-500">· {s.count} ({Math.round(s.share * 100)}%)</span></p>
                    <ul className="mt-1 flex flex-col gap-1">
                      {s.topics.slice(0, 6).map((t) => (
                        <li key={t.topic}>
                          <button
                            type="button"
                            onClick={() => { setSubject(s.subject); setTopic(t.topic === 'Sem assunto' ? '' : t.topic); }}
                            aria-pressed={subject === s.subject && topic === t.topic}
                            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-surface-card ${subject === s.subject && topic === t.topic ? 'bg-primary/10' : ''}`}
                          >
                            <span className="h-2 shrink-0 rounded-full bg-primary" style={{ width: `${Math.max(6, Math.round(t.share * 80))}px` }} aria-hidden />
                            <span className="flex-1">{t.topic}</span>
                            <span className="text-graphite-500">{t.count} · {t.years.slice(0, 3).join(', ')}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
      ) : null}

      {seriesId ? (
        <Card className="bg-white">
          <h3 className="font-bold">Gerar</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
            <input className={input} placeholder="Disciplina (ex.: Física)" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Disciplina" />
            <input className={input} placeholder="Assunto (opcional)" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Assunto" />
            <select className={input} value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)} aria-label="Dificuldade">
              {DIFFICULTIES.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
            <select className={input} value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Quantidade">
              {Array.from({ length: MAX_GENERATED }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} questão(ões)</option>)}
            </select>
          </div>
          <Button type="button" className="mt-3" onClick={() => void generate()} disabled={busy || subject.trim().length < 2}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{busy ? 'Gerando e conferindo… (até 2 minutos)' : 'Gerar e conferir'}
          </Button>
          {error ? <p role="alert" className="mt-2 text-sm text-alert">{error}</p> : null}
          {result ? (
            <div className="mt-3 text-sm">
              <p className="font-semibold">{result.published.length} de {result.requested} publicada(s){result.examplesUsed ? ` · ${result.examplesUsed} questão(ões) real(is) usadas como referência de estilo` : ''}.</p>
              {result.published.length ? (
                <ul className="mt-1 flex flex-col gap-1">
                  {result.published.map((q) => (
                    <li key={q.id} className="rounded-lg bg-success/10 px-2 py-1 text-xs">
                      <Link to={`/app/questoes?questionId=${q.id}`} className="font-semibold underline">Ver questão</Link>{q.topic ? ` · ${q.topic}` : ''} · {q.excerpt}
                    </li>
                  ))}
                </ul>
              ) : null}
              {result.rejected.length ? (
                <>
                  <p className="mt-2 font-semibold text-alert">Não publicadas</p>
                  <ul className="mt-1 flex flex-col gap-1">
                    {result.rejected.map((r, i) => <li key={i} className="rounded-lg bg-alert/10 px-2 py-1 text-xs">{r.reason}{r.excerpt ? ` · ${r.excerpt}` : ''}</li>)}
                  </ul>
                </>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
