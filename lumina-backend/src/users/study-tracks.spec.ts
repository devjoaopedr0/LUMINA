import { describe, expect, it } from 'vitest';
import { normalizeStudyTrack } from './study-tracks';

describe('trilha de estudo', () => {
  it('aceita só as trilhas da lista e guarda o nome só em OUTRO', () => {
    expect(normalizeStudyTrack('ENEM', 'x')).toEqual({ studyTrack: 'ENEM', studyTrackOther: null });
    expect(normalizeStudyTrack('OUTRO', '  Concurso da\nPM  ')).toEqual({ studyTrack: 'OUTRO', studyTrackOther: 'Concurso da PM' });
    expect(normalizeStudyTrack('OUTRO', '   ')).toEqual({ studyTrack: 'OUTRO', studyTrackOther: null });
    expect(normalizeStudyTrack('ITA', null)).toEqual({ studyTrack: null, studyTrackOther: null });
    expect(normalizeStudyTrack(null, 'ESA')).toEqual({ studyTrack: null, studyTrackOther: null });
    expect(normalizeStudyTrack('OUTRO', 'a'.repeat(120)).studyTrackOther).toHaveLength(80);
  });
});
