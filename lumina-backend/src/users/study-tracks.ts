/**
 * Trilhas que o aluno escolhe no cadastro: os vestibulares (ou outro objetivo)
 * que ele quer trilhar agora. Pode marcar mais de um. Só entram as provas que
 * a Lumina já atende; o resto vai em "OUTRO", com o nome digitado, e serve
 * para decidir o que vem depois (docs/VESTIBULARES_PROXIMOS.md). Mesma lista
 * em lumina-app/src/lib/study-tracks.ts.
 */
export const STUDY_TRACKS = ['ENEM', 'FUVEST', 'UNICAMP', 'UNESP', 'UERJ', 'UECE', 'ITA', 'IME', 'OUTRO'] as const;
export type StudyTrack = (typeof STUDY_TRACKS)[number];

/** Normaliza (trilhas, outro): só as da lista, sem repetir, na ordem da lista; o texto só vale com "OUTRO". */
export function normalizeStudyTracks(
  tracks: readonly string[] | null | undefined,
  other: string | null | undefined,
): { studyTracks: StudyTrack[]; studyTrackOther: string | null } {
  const chosen = new Set(tracks ?? []);
  const studyTracks = STUDY_TRACKS.filter((t) => chosen.has(t));
  const text = studyTracks.includes('OUTRO') ? (other ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  return { studyTracks, studyTrackOther: text || null };
}
