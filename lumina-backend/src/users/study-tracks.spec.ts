import { describe, expect, it } from 'vitest';
import { normalizeStudyTracks } from './study-tracks';
import { mergeTeacherSubjects, teacherSubjectsOf, teachesSubject } from './teacher-subjects';

describe('trilhas de estudo', () => {
  it('aceita várias, só as da lista, sem repetir e na ordem da lista; o nome só vale com OUTRO', () => {
    expect(normalizeStudyTracks(['FUVEST', 'ENEM', 'ENEM'], 'x')).toEqual({ studyTracks: ['ENEM', 'FUVEST'], studyTrackOther: null });
    expect(normalizeStudyTracks(['OUTRO', 'UERJ'], '  Concurso da\nPM  ')).toEqual({ studyTracks: ['UERJ', 'OUTRO'], studyTrackOther: 'Concurso da PM' });
    expect(normalizeStudyTracks(['OUTRO'], '   ')).toEqual({ studyTracks: ['OUTRO'], studyTrackOther: null });
    expect(normalizeStudyTracks(['IME', 'ITA', 'UECE'], null)).toEqual({ studyTracks: ['UECE', 'ITA', 'IME'], studyTrackOther: null });
    expect(normalizeStudyTracks(['ESA'], null)).toEqual({ studyTracks: [], studyTrackOther: null });
    expect(normalizeStudyTracks(null, 'ESA')).toEqual({ studyTracks: [], studyTrackOther: null });
    expect(normalizeStudyTracks(['OUTRO'], 'a'.repeat(120)).studyTrackOther).toHaveLength(80);
  });
});

describe('matérias do professor', () => {
  it('junta a matéria antiga com a lista e lê contas antigas', () => {
    expect(mergeTeacherSubjects('Física', ['Matemática', 'Física', ' '])).toEqual(['Física', 'Matemática']);
    expect(teacherSubjectsOf({ subject: 'Física', subjects: [] })).toEqual(['Física']);
    expect(teacherSubjectsOf({ subject: 'Física', subjects: ['Física', 'Química'] })).toEqual(['Física', 'Química']);
    expect(teachesSubject({ subject: 'Física', subjects: ['Física', 'Química'] }, 'química')).toBe(true);
    expect(teachesSubject({ subject: 'Física' }, 'Biologia')).toBe(false);
  });
});
