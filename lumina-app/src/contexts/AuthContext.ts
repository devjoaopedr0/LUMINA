import { createContext, useContext } from 'react';
import type { ApiUser, UpdateProfilePayload } from '@/lib/api';

export interface SignupData {
  institution?: { name: string; email: string; phone?: string };
  accountType?: 'STUDENT_INDEPENDENT' | 'TEACHER';
  asInstitution?: boolean;
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
  teacherSubject?: string;
  teacherSubjects?: string[];
  studyTracks?: import('@/lib/study-tracks').StudyTrack[];
  studyTrackOther?: string;
  acceptTerms: true;
}

export interface AuthContextValue {
  user: ApiUser | null;
  loading: boolean;
  /** A sessão existe, mas a API não respondeu (rede ou servidor). Não é logout. */
  connectionError: boolean;
  /** Tenta carregar a sessão de novo depois de uma falha de conexão. */
  retrySession: () => void;
  login: (email: string, password: string) => Promise<ApiUser>;
  /** Entra com tokens já emitidos pela API (volta do login com Google). */
  loginWithTokens: (accessToken: string, refreshToken?: string | null) => Promise<ApiUser>;
  signup: (data: SignupData) => Promise<ApiUser>;
  setPassword: (password: string) => Promise<ApiUser>;
  verifyEmail: (code: string) => Promise<ApiUser>;
  resendVerification: () => Promise<void>;
  updateProfile: (data: UpdateProfilePayload) => Promise<ApiUser>;
  /** Guarda a conta devolvida por uma etapa do cadastro. */
  replaceUser: (user: ApiUser) => void;
  /** Registra o aceite da versão vigente dos Termos. */
  acceptTerms: () => Promise<ApiUser>;
  logout: () => void;
  logoutAll: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  return ctx;
}
