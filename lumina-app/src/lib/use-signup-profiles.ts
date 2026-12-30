import { useEffect, useState } from 'react';
import { apiSignupProfiles } from '@/lib/api';
import type { SignupProfile } from '@/lib/signup-flow';

/** Perfis abertos para inscrição. Até a API responder (ou se ela falhar), só aluno. */
export function useSignupProfiles(): SignupProfile[] {
  const [profiles, setProfiles] = useState<SignupProfile[]>(['STUDENT']);
  useEffect(() => {
    let alive = true;
    apiSignupProfiles().then((result) => { if (alive) setProfiles(result.profiles); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return profiles;
}
