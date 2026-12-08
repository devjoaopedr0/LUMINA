import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, TrendingUp } from 'lucide-react';
import { getAccessToken } from '@/lib/auth';
import { StudentEvolutionView } from '@/components/StudentEvolutionView';
import { ApiError, apiClassReport, apiCompareClasses, apiReportScopeLite, apiStudentEvolution } from '@/lib/api';
import {
  formatChange,
  pct,
  trendTone,
  type ClassComparison,
  type Delta,
  type ReportScope,
  type StudentEvolution,
} from '@/lib/institution';

const TONE = { good: 'text-emerald-700', bad: 'text-red-700', neutral: 'text-graphite-500' } as const;
const errorText = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

function Change({ d, unit, lowerIsBetter = false }: { d: Delta; unit: 'pp' | 'min' | 'count' | 'points'; lowerIsBetter?: boolean }) {
  return <span className={`text-xs font-semibold ${TONE[trendTone(d.trend, lowerIsBetter)]}`}>{formatChange(d.change, unit)}</span>;
}

/**
 * Evolução (Fase 3, item 43). O aluno só é comparado com o próprio
 * histórico; professor e gestão veem a evolução de cada aluno, um por vez,
 * e as turmas lado a lado (só agregados). Sem ranking nem média da turma.
 */
export function ComparePage() {
  const [days, setDays] = useState(30);
  const [scope, setScope] = useState<ReportScope | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [classes, setClasses] = useState<ClassComparison | null>(null);
  const [me, setMe] = useState<StudentEvolution | null>(null);
  const [studentClass, setStudentClass] = useState('');
  const [students, setStudents] = useState<{ id: string; name: string }[]>([]);
  const [studentId, setStudentId] = useState('');
  const [student, setStudent] = useState<StudentEvolution | null>(null);
  const [error, setError] = useState('');
  const token = () => getAccessToken() ?? '';

  useEffect(() => {
    apiReportScopeLite(token())
      .then((s) => {
        setScope(s);
        const all = [...new Map([...s.teacherClasses, ...s.institutionClasses].map((c) => [c.id, c])).values()];
        setSelected(all.slice(0, 3).map((c) => c.id));
        setStudentClass(all[0]?.id ?? '');
      })
      .catch(() => setScope({ teacherClasses: [], institution: null, institutionClasses: [] }));
  }, []);

  const allClasses = scope ? [...new Map([...scope.teacherClasses, ...scope.institutionClasses].map((c) => [c.id, c])).values()] : [];
  const isStaff = allClasses.length > 0;

  useEffect(() => {
    if (!scope) return;
    setError('');
    if (isStaff && selected.length) {
      apiCompareClasses(token(), selected, days).then(setClasses).catch((e) => setError(errorText(e, 'Não foi possível comparar as turmas.')));
    }
    if (!isStaff) {
      apiStudentEvolution(token(), 'me', days).then(setMe).catch((e) => setError(errorText(e, 'Não foi possível carregar sua evolução.')));
    }
  }, [scope, isStaff, selected, days]);

  // Alunos da turma escolhida, em ordem alfabética: a lista não sugere posição.
  useEffect(() => {
    if (!studentClass) return;
    setStudentId('');
    setStudent(null);
    apiClassReport(token(), studentClass, { days: 7 })
      .then((r) => setStudents((r.class?.students ?? []).map((st) => ({ id: st.id, name: st.name })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))))
      .catch(() => setStudents([]));
  }, [studentClass]);

  useEffect(() => {
    if (!studentId) return;
    setStudent(null);
    apiStudentEvolution(token(), studentId, days).then(setStudent).catch((e) => setError(errorText(e, 'Não foi possível carregar a evolução do aluno.')));
  }, [studentId, days]);

  function toggle(id: string) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 6 ? cur : [...cur, id]));
  }

  return (
    <main className="min-h-screen bg-surface-card px-4 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/app" className="inline-flex items-center gap-1 text-sm font-semibold"><ArrowLeft size={15} />Visão geral</Link>
        <h1 className="mt-6 flex items-center gap-2 text-3xl font-bold"><TrendingUp size={26} />{isStaff ? 'Evolução' : 'Minha evolução'}</h1>
        <p className="mt-1 text-sm text-graphite-500">
          {isStaff
            ? 'A evolução de cada aluno com o próprio histórico, e as turmas lado a lado.'
            : 'Você comparado só com você mesmo: o período atual contra o anterior, por matéria, assunto, simulado e competência.'}{' '}
          Nenhum aluno é comparado com os colegas.
        </p>

        <label className="mt-4 inline-flex items-center gap-2 text-sm">Período
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-lg border bg-white p-1.5">
            <option value={7}>Últimos 7 dias</option>
            <option value={30}>Últimos 30 dias</option>
            <option value={90}>Últimos 90 dias</option>
          </select>
        </label>

        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {!scope && <p role="status" className="mt-6">Carregando…</p>}

        {isStaff && (
          <>
            <section className="mt-6 rounded-2xl border bg-white p-5">
              <h2 className="text-lg font-semibold">Evolução de um aluno</h2>
              <p className="text-sm text-graphite-500">Cada aluno com o próprio histórico, um por vez.</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <label className="text-sm">Turma
                  <select value={studentClass} onChange={(e) => setStudentClass(e.target.value)} className="ml-2 rounded-lg border bg-white p-1.5">
                    {allClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="text-sm">Aluno
                  <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className="ml-2 rounded-lg border bg-white p-1.5" disabled={!students.length}>
                    <option value="">{students.length ? 'Escolha um aluno' : 'Turma sem alunos'}</option>
                    {students.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                  </select>
                </label>
              </div>
              {studentId && !student && !error && <p role="status" className="mt-3 text-sm">Carregando…</p>}
            </section>
            {student && <><h2 className="mt-5 text-xl font-bold">{student.student.name}</h2><StudentEvolutionView data={student} own={false} /></>}

            <h2 className="mt-10 text-lg font-semibold">Turmas lado a lado</h2>
            <fieldset className="mt-4 flex flex-wrap gap-2">
              <legend className="mb-2 text-sm font-semibold">Turmas (até 6)</legend>
              {allClasses.map((c) => (
                <button key={c.id} type="button" aria-pressed={selected.includes(c.id)} onClick={() => toggle(c.id)} className={`rounded-full border px-3 py-1.5 text-sm ${selected.includes(c.id) ? 'bg-graphite text-white' : 'bg-white'}`}>{c.name}</button>
              ))}
            </fieldset>
            {classes && (
              <>
                <div className="mt-5 overflow-x-auto rounded-2xl border bg-white">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="bg-surface-card text-left text-xs text-graphite-500">
                      <tr><th className="p-3">Turma</th><th className="p-3">Acerto</th><th className="p-3">Participação</th><th className="p-3">Estudo por aluno ativo</th><th className="p-3">Entregas</th><th className="p-3">Em risco</th></tr>
                    </thead>
                    <tbody>
                      {classes.classes.map((c) => (
                        <tr key={c.id} className="border-t">
                          <td className="p-3 font-semibold">{c.name}<span className="block text-xs font-normal text-graphite-500">{c.activeStudentCount}/{c.studentCount} ativos</span></td>
                          <td className="p-3">{pct(c.accuracy.current)} <Change d={c.accuracy} unit="pp" /></td>
                          <td className="p-3">{pct(c.participationRate.current)} <Change d={c.participationRate} unit="pp" /></td>
                          <td className="p-3">{c.minutesPerActive.current ?? 0} min <Change d={c.minutesPerActive} unit="min" /></td>
                          <td className="p-3">{c.submissions.current ?? 0} <Change d={c.submissions} unit="count" /></td>
                          <td className="p-3">{c.studentsAtRisk.current ?? 0} <Change d={c.studentsAtRisk} unit="count" lowerIsBetter /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-graphite-500">Variação em relação aos {days} dias anteriores. Acerto só aparece com pelo menos 10 respostas.</p>
                {classes.subjects.length > 0 && (
                  <div className="mt-5 overflow-x-auto rounded-2xl border bg-white">
                    <table className="w-full min-w-[480px] text-sm">
                      <thead className="bg-surface-card text-left text-xs text-graphite-500">
                        <tr><th className="p-3">Matéria (acerto)</th>{classes.classes.map((c) => <th key={c.id} className="p-3">{c.name}</th>)}</tr>
                      </thead>
                      <tbody>
                        {classes.subjects.map((s) => (
                          <tr key={s.subject} className="border-t"><td className="p-3">{s.subject}</td>{classes.classes.map((c) => <td key={c.id} className="p-3">{pct(s.byClass[c.id] ?? null)}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {!isStaff && me && <StudentEvolutionView data={me} own />}
      </div>
    </main>
  );
}
