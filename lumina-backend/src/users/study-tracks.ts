/**
 * Trilha que o aluno escolhe no cadastro: o vestibular (ou outro objetivo) que
 * ele quer trilhar agora. Só entram as provas que a Lumina já atende; o resto
 * vai em "OUTRO", com o nome digitado, e serve para decidir o que vem depois
 * (docs/VESTIBULARES_PROXIMOS.md). Mesma lista em lumina-app/src/lib/study-tracks.ts.
 */
export const STUDY_TRACKS = ['ENEM', 'FUVEST', 'UNICAMP', 'UNESP', 'UERJ', 'OUTRO'] as const;
export type StudyTrack = (typeof STUDY_TRACKS)[number];

/** Normaliza a dupla (trilha, outro): o texto só vale em "OUTRO", numa linha e curto. */
export function normalizeStudyTrack(track: string | null | undefined, other: string | null | undefined): { studyTrack: StudyTrack | null; studyTrackOther: string | null } {
  const studyTrack = track && (STUDY_TRACKS as readonly string[]).includes(track) ? (track as StudyTrack) : null;
  const text = studyTrack === 'OUTRO' ? (other ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  return { studyTrack, studyTrackOther: text || null };
}
