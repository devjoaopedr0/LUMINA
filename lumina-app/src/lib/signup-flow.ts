/**
 * Cadastro em etapas: conta → e-mail → plano → escolhas. A etapa em que a
 * pessoa parou vem do servidor (`user.signupStep`), então dá para retomar em
 * outro aparelho. Sem dependências do app, para testar direto no Node
 * (test/cadastro-etapas.check.ts). Mesmas etapas em
 * lumina-backend/src/signup/signup-steps.ts.
 */
export type StudentStep = 'PLAN' | 'COURSE' | 'TRACKS' | 'UNIVERSITY';
export type SignupStep = StudentStep | 'SUBJECTS' | 'INSTITUTION';
export type SignupProfile = 'STUDENT' | 'TEACHER' | 'INSTITUTION';
/** Telas, com o nome que aparece no endereço (/cadastro/plano). */
export type SignupScreen = 'conta' | 'email' | 'plano' | 'curso' | 'vestibulares' | 'universidade' | 'materias' | 'instituicao';

export const SIGNUP_PATH = '/cadastro';

export const SCREEN_LABEL: Record<SignupScreen, string> = {
  conta: 'Sua conta',
  email: 'Confirmar e-mail',
  plano: 'Plano e pagamento',
  curso: 'Curso',
  vestibulares: 'Vestibulares',
  universidade: 'Universidade',
  materias: 'Suas matérias',
  instituicao: 'Sua instituição',
};

const SCREEN_OF_STEP: Record<SignupStep, SignupScreen> = {
  PLAN: 'plano',
  COURSE: 'curso',
  TRACKS: 'vestibulares',
  UNIVERSITY: 'universidade',
  SUBJECTS: 'materias',
  INSTITUTION: 'instituicao',
};

/** Escolhas do aluno: dá para voltar e mudar enquanto o cadastro não termina. */
const CHOICES: SignupScreen[] = ['curso', 'vestibulares', 'universidade'];

export interface SignupUser {
  emailVerified: boolean;
  hasPassword: boolean;
  /** null (ou ausente, numa API antiga) = cadastro concluído. */
  signupStep?: SignupStep | null;
}

export function signupProfile(user: SignupUser): SignupProfile {
  if (user.signupStep === 'SUBJECTS') return 'TEACHER';
  if (user.signupStep === 'INSTITUTION') return 'INSTITUTION';
  return 'STUDENT';
}

/** Conta criada pelo Google: já vem com o e-mail confirmado e sem senha. */
const fromGoogle = (user: SignupUser) => user.emailVerified && !user.hasPassword;

/** Todas as telas do cadastro, na ordem. Quem veio do Google não confirma e-mail. */
export function signupScreens(profile: SignupProfile, google = false): SignupScreen[] {
  const start: SignupScreen[] = google ? ['conta'] : ['conta', 'email'];
  if (profile === 'TEACHER') return [...start, 'materias'];
  if (profile === 'INSTITUTION') return [...start, 'instituicao'];
  return [...start, 'plano', ...CHOICES];
}

/** Onde a pessoa parou; null = cadastro concluído. */
export function currentScreen(user: SignupUser): SignupScreen | null {
  if (!user.signupStep) return null;
  return user.emailVerified ? SCREEN_OF_STEP[user.signupStep] : 'email';
}

/**
 * A tela que o endereço pedido pode mostrar: a atual ou uma escolha já feita.
 * Qualquer outra (pular o pagamento, voltar à conta) leva à atual.
 */
export function resolveScreen(user: SignupUser, asked: string | undefined): SignupScreen | null {
  const current = currentScreen(user);
  if (!current) return null;
  const reached = CHOICES.slice(0, CHOICES.indexOf(current) + 1);
  return reached.find((screen) => screen === asked) ?? current;
}

/** Para onde o botão "Voltar" leva; null quando não há volta (conta criada, e-mail confirmado, plano pago). */
export function previousScreen(screen: SignupScreen): SignupScreen | null {
  return CHOICES[CHOICES.indexOf(screen) - 1] ?? null;
}

export function nextChoice(screen: SignupScreen): SignupScreen | null {
  return CHOICES.includes(screen) ? (CHOICES[CHOICES.indexOf(screen) + 1] ?? null) : null;
}

export function signupProgress(screen: SignupScreen, profile: SignupProfile, google = false): { position: number; total: number; label: string } {
  const screens = signupScreens(profile, google);
  return { position: screens.indexOf(screen) + 1, total: screens.length, label: SCREEN_LABEL[screen] };
}

export const progressOf = (screen: SignupScreen, user: SignupUser) => signupProgress(screen, signupProfile(user), fromGoogle(user));

/** "Marina", "de Souza Lima" → "marina.lima", só com o que o servidor aceita. */
export function suggestUsername(firstName: string, lastName: string): string {
  const clean = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().split(/ +/);
  const first = clean(firstName)[0] ?? '';
  const last = clean(lastName).at(-1) ?? '';
  return [first, last].filter(Boolean).join('.').slice(0, 30);
}

export interface AccountFields {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
  acceptTerms: boolean;
}

/** Mensagem de cada campo com problema, em português (mesmas regras do servidor). */
export function accountErrors(fields: AccountFields): Partial<Record<keyof AccountFields, string>> {
  const errors: Partial<Record<keyof AccountFields, string>> = {};
  if (fields.firstName.trim().length < 2) errors.firstName = 'Digite seu nome.';
  if (fields.lastName.trim().length < 2) errors.lastName = 'Digite seu sobrenome.';
  if (!/^[a-z0-9_.]{3,30}$/.test(fields.username)) errors.username = 'Use de 3 a 30 letras sem acento, números, ponto ou "_".';
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(fields.email.trim())) errors.email = 'Digite um e-mail válido, por exemplo: nome@gmail.com.';
  if (fields.password.length < 8) errors.password = 'A senha precisa ter pelo menos 8 caracteres.';
  else if (fields.password.length > 72) errors.password = 'A senha pode ter até 72 caracteres.';
  if (!fields.acceptTerms) errors.acceptTerms = 'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.';
  return errors;
}

export const COMMON_COURSES = ['Medicina', 'Direito', 'Psicologia', 'Enfermagem', 'Odontologia', 'Administração', 'Ciência da Computação', 'Engenharia Civil', 'Arquitetura e Urbanismo', 'Medicina Veterinária'];

const UNIVERSITY_OF_TRACK: Record<string, string> = { FUVEST: 'USP', UNICAMP: 'Unicamp', UNESP: 'Unesp', UERJ: 'UERJ', UECE: 'UECE', ITA: 'ITA', IME: 'IME' };

/** Universidades dos vestibulares marcados, para escolher com um toque. */
export function suggestedUniversities(tracks: readonly string[] | null | undefined): string[] {
  return (tracks ?? []).map((track) => UNIVERSITY_OF_TRACK[track]).filter(Boolean);
}
