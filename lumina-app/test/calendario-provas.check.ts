import assert from 'node:assert/strict';
import { catalogOptions, countdownLabel, examsByDay, formatExamDays, isOngoing, nextExam, type StudentExam } from '../src/lib/exam-calendar.ts';

const exam = (over: Partial<StudentExam>): StudentExam => ({
  id: 'x', title: 'Prova', description: null, date: '2027-01-10', endDate: null, status: 'PROPRIA', source: null, catalogKey: null, focus: 'OUTRA', daysLeft: 10, dateChanged: false, ...over,
});

assert.equal(formatExamDays({ date: '2027-11-07', endDate: null }), '07/11/2027');
assert.equal(formatExamDays({ date: '2026-12-06', endDate: '2026-12-07' }), '06/12 a 07/12/2026');

assert.equal(countdownLabel(0), 'É hoje');
assert.equal(countdownLabel(1), 'É amanhã');
assert.equal(countdownLabel(336), 'Faltam 336 dias');
assert.equal(countdownLabel(-1, true), 'Acontecendo agora');
assert.equal(countdownLabel(-3), 'Já aconteceu');

// A próxima prova: a que está acontecendo (2º dia hoje) vem antes das futuras; as que já passaram saem.
const fuvest = exam({ id: 'f', title: 'Fuvest 2ª fase', date: '2026-12-06', endDate: '2026-12-07' });
const unesp = exam({ id: 'u', title: 'Unesp 2ª fase', date: '2026-12-13', endDate: '2026-12-14' });
const old = exam({ id: 'o', date: '2026-12-01' });
assert.equal(nextExam([unesp, old, fuvest], '2026-12-07')?.id, 'f');
assert.equal(isOngoing(fuvest, '2026-12-07'), true);
assert.equal(isOngoing(fuvest, '2026-12-06'), false);
assert.equal(nextExam([old], '2026-12-07'), null);

// O catálogo não repete o que o aluno já marcou.
const catalog = [
  { key: 'enem-1:2027', phaseId: 'enem-1', title: 'ENEM 2027 · 1º dia', description: '', date: '2027-11-07', endDate: null, status: 'PREVISTA' as const, source: null, focus: 'ENEM_DIA_1' as const },
  { key: 'enem-2:2027', phaseId: 'enem-2', title: 'ENEM 2027 · 2º dia', description: '', date: '2027-11-14', endDate: null, status: 'PREVISTA' as const, source: null, focus: 'ENEM_DIA_2' as const },
];
assert.deepEqual(catalogOptions(catalog, [exam({ catalogKey: 'enem-1:2027' })]).map((c) => c.key), ['enem-2:2027']);

// No calendário, prova de dois dias aparece nos dois.
const days = examsByDay([fuvest, exam({ title: 'Simulado', date: '2026-12-07' })]);
assert.deepEqual(days.get('2026-12-06'), ['Fuvest 2ª fase']);
assert.deepEqual(days.get('2026-12-07'), ['Fuvest 2ª fase', 'Simulado']);
assert.equal(days.has('2026-12-08'), false);

console.log('calendario-provas: ok');
