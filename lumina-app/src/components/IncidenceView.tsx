import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/contexts/AuthContext';
import { useExamCoverage } from '@/hooks/useExamCoverage';
import { apiGetTopicMastery, apiTopicIncidence, type TopicIncidence, type TopicMasteryEntry } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { INCIDENCE_LABEL, practiceLink, rankIncidence, shareLabel, studyFirst, studyReason, type IncidenceLevel } from '@/lib/incidence';
import { trackBankExams } from '@/lib/study-tracks';
import { MASTERY_BAND_CLASS, MASTERY_BAND_LABEL, masteryBand } from '@/lib/topic-mastery';

const LEVEL_CLASS: Record<IncidenceLevel, string> = {
  MUITO: 'bg-graphite text-white',
  AS_VEZES: 'bg-primary/10 text-primary-700',
  POUCO: 'bg-surface-card text-graphite-500',
};
const PAGE = 20;
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
const questionsLabel = (n: number) => `${n} ${n === 1 ? 'questão' : 'questões'}`;

/** O que mais cai em cada prova, ao lado do que o aluno já domina. */
export function IncidenceView() {
  const { user } = useAuth();
  const { coverage, loaded } = useExamCoverage();
  const [picked, setPicked] = useState('');
  // Abre na primeira prova das trilhas do aluno; sem trilha, na que tem mais questões.
  const exam = picked || trackBankExams(user?.studyTracks, coverage)[0] || coverage?.[0]?.exam || '';
  const [data, setData] = useState<{ incidence: TopicIncidence; mastery: TopicMasteryEntry[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [subjectId, setSubjectId] = useState('');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    if (!exam) return;
    let active = true;
    const token = getAccessToken() ?? '';
    setData(null);
    setFailed(false);
    Promise.all([apiTopicIncidence(token, exam), apiGetTopicMastery(token)])
      .then(([incidence, mastery]) => { if (active) setData({ incidence, mastery }); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [exam]);

  const ranked = useMemo(() => (data ? rankIncidence(data.incidence, data.mastery) : []), [data]);
  const subjects = useMemo(
    () => [...new Map(ranked.map((topic) => [topic.subjectId, topic.subject]))].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')),
    [ranked],
  );
  const inSubject = subjectId ? ranked.filter((topic) => topic.subjectId === subjectId) : ranked;
  const first = studyFirst(inSubject);
  const rows = search.trim() ? inSubject.filter((topic) => plain(topic.topic).includes(plain(search.trim()))) : inSubject;
  const years = data?.incidence.years ?? [];
  const period = years.length > 1 ? `de ${years[years.length - 1]} a ${years[0]}` : years.length ? `de ${years[0]}` : '';

  if (failed || (loaded && !exam)) {
    return <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">Não foi possível carregar o que mais cai. Recarregue a página para tentar novamente.</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3">
        <label className="text-sm font-semibold">
          Prova
          <select value={exam} onChange={(e) => { setPicked(e.target.value); setSubjectId(''); setSearch(''); setShown(PAGE); }} className="mt-1 block rounded-xl border border-surface-line bg-white px-3 py-2 font-normal">
            {(coverage ?? []).map((item) => <option key={item.exam} value={item.exam}>{item.exam}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">
          Matéria
          <select value={subjectId} onChange={(e) => { setSubjectId(e.target.value); setShown(PAGE); }} className="mt-1 block rounded-xl border border-surface-line bg-white px-3 py-2 font-normal">
            <option value="">Todas</option>
            {subjects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      </div>

      {!data ? <p role="status" className="rounded-xl bg-white p-6 text-sm text-graphite-500">Contando as questões da prova…</p> : ranked.length === 0 ? (
        <Card className="bg-white p-6"><p className="text-sm text-graphite-500">Ainda não há questões desta prova separadas por assunto.</p></Card>
      ) : (
        <>
          {first.length > 0 && (
            <section aria-labelledby="comece-por-aqui">
              <h2 id="comece-por-aqui" className="text-xl font-bold">Comece por aqui</h2>
              <p className="mt-1 text-sm text-graphite-500">Os assuntos que mais caem e que você ainda não domina.</p>
              <ol className="mt-3 space-y-2">
                {first.map((topic, index) => (
                  <li key={topic.topicId} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-surface-line bg-white p-4">
                    <span className="w-4 text-lg font-bold text-primary-700">{index + 1}</span>
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="font-semibold">{topic.topic} <span className="font-normal text-graphite-500">· {topic.subject}</span></p>
                      <p className="text-sm text-graphite-500">{questionsLabel(topic.questions)} {period}. {studyReason(topic)}</p>
                    </div>
                    <Link to={practiceLink(topic, exam)} aria-label={`Praticar ${topic.topic}`} className="rounded-lg bg-graphite px-4 py-2 text-sm font-semibold text-white">Praticar</Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section aria-labelledby="todos-os-assuntos">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="todos-os-assuntos" className="text-xl font-bold">Todos os assuntos</h2>
                <p className="mt-1 text-sm text-graphite-500">{rows.length} {rows.length === 1 ? 'assunto' : 'assuntos'}, do que mais cai para o que menos cai.</p>
              </div>
              <label className="flex items-center gap-2 rounded-xl border border-surface-line bg-white px-3 py-2 text-sm">
                <Search size={16} aria-hidden />
                <input value={search} onChange={(e) => { setSearch(e.target.value); setShown(PAGE); }} placeholder="Buscar assunto" aria-label="Buscar assunto" className="w-40 bg-transparent outline-none" />
              </label>
            </div>
            <ul className="mt-3 divide-y divide-surface-line rounded-xl border border-surface-line bg-white">
              {rows.slice(0, shown).map((topic) => {
                const band = topic.mastery ? masteryBand(topic.mastery.status) : 'NAO_ESTUDADO';
                return (
                  <li key={topic.topicId}>
                    <Link to={practiceLink(topic, exam)} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-surface-card">
                      <span className="min-w-0 flex-1 basis-52">
                        <span className="block font-semibold">{topic.topic}</span>
                        <span className="block text-xs text-graphite-500">
                          {topic.subject} · {questionsLabel(topic.questions)} ({shareLabel(topic.share)}){years.length > 1 ? ` · em ${topic.years.length} de ${years.length} anos` : ''}
                        </span>
                      </span>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${LEVEL_CLASS[topic.level]}`}>{INCIDENCE_LABEL[topic.level]}</span>
                      <span className={`rounded-full border px-2.5 py-1 text-xs ${MASTERY_BAND_CLASS[band]}`}>{MASTERY_BAND_LABEL[band]}</span>
                    </Link>
                  </li>
                );
              })}
              {rows.length === 0 && <li className="p-4 text-sm text-graphite-500">Nenhum assunto com esse nome.</li>}
            </ul>
            {rows.length > shown && (
              <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mt-3 rounded-lg border border-surface-line bg-white px-4 py-2 text-sm font-semibold">Mostrar mais assuntos</button>
            )}
          </section>

          <p className="text-xs text-graphite-500">
            Conta {questionsLabel(data.incidence.questions)} da prova {exam} que estão na Lumina {period}, com todas as aplicações de cada ano. “Cai muito” são os
            assuntos que juntos somam metade delas. Mostra o que já caiu; não garante o que vai cair.
            {exam.trim().toUpperCase() === 'ENEM' ? ' Inglês e Espanhol aparecem os dois, mas na prova você responde só a língua que escolheu.' : ''}
          </p>
        </>
      )}
    </div>
  );
}
