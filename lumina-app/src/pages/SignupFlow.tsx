import { useEffect, useRef } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { CourseStep, InstitutionStep, SubjectsStep, TracksStep, UniversityStep } from '@/components/signup/ChoiceSteps';
import { EmailStep } from '@/components/signup/EmailStep';
import { PlanStep } from '@/components/signup/PlanStep';
import { SignupProgress } from '@/components/signup/SignupProgress';
import { useAuth } from '@/contexts/AuthContext';
import { nextChoice, previousScreen, progressOf, resolveScreen, SIGNUP_PATH, type SignupScreen } from '@/lib/signup-flow';

const TEXT: Record<Exclude<SignupScreen, 'conta'>, { title: string; subtitle: string }> = {
  email: { title: 'Confirme seu e-mail', subtitle: '' },
  plano: { title: 'Escolha seu plano', subtitle: 'O Premium libera a Lumina inteira. O pagamento é feito na página segura do provedor.' },
  curso: { title: 'Qual curso você quer fazer?', subtitle: 'Usamos para calcular sua meta de nota. Dá para trocar depois, no perfil.' },
  vestibulares: { title: 'Escolha seus vestibulares', subtitle: 'O banco de questões e o plano de estudos começam por eles.' },
  universidade: { title: 'Onde você quer estudar?', subtitle: 'Com o curso, define a nota de corte que vira sua meta.' },
  materias: { title: 'O que você leciona?', subtitle: 'Suas questões e temas de redação partem dessas matérias.' },
  instituicao: { title: 'Dados da sua instituição', subtitle: 'Última etapa: sua conta passa a ser a da direção.' },
};

/** Cadastro depois da conta criada. O servidor diz a etapa; o endereço só permite rever escolhas já feitas. */
export function SignupFlow() {
  const { user, logout } = useAuth();
  const { etapa } = useParams();
  const navigate = useNavigate();
  const screen = user ? resolveScreen(user, etapa) : null;

  // Tela nova: volta ao topo e leva o leitor de tela ao título.
  const shown = useRef<SignupScreen | null>(null);
  useEffect(() => {
    if (shown.current && screen && shown.current !== screen) {
      window.scrollTo(0, 0);
      document.querySelector('h1')?.focus();
    }
    shown.current = screen;
  }, [screen]);

  if (!user || !screen || screen === 'conta') return <Navigate to="/app" replace />;
  if (etapa !== screen) return <Navigate to={`${SIGNUP_PATH}/${screen}`} replace />;

  const back = previousScreen(screen);
  const next = nextChoice(screen);
  const choice = {
    onNext: () => navigate(next ? `${SIGNUP_PATH}/${next}` : '/app', { replace: !next }),
    onBack: back ? () => navigate(`${SIGNUP_PATH}/${back}`) : undefined,
  };
  const { title, subtitle } = TEXT[screen];

  return (
    <AuthLayout
      wide={screen !== 'email'}
      title={title}
      subtitle={screen === 'email' ? `Enviamos um código de 6 dígitos para ${user.email}.` : subtitle}
      top={<SignupProgress {...progressOf(screen, user)} />}
    >
      {screen === 'email' ? <EmailStep /> : null}
      {screen === 'plano' ? <PlanStep /> : null}
      {screen === 'curso' ? <CourseStep {...choice} /> : null}
      {screen === 'vestibulares' ? <TracksStep {...choice} /> : null}
      {screen === 'universidade' ? <UniversityStep {...choice} /> : null}
      {screen === 'materias' ? <SubjectsStep /> : null}
      {screen === 'instituicao' ? <InstitutionStep /> : null}

      <p className="mt-10 text-center text-xs text-graphite-500">
        Seu progresso fica salvo na conta.{' '}
        <button type="button" onClick={logout} className="font-semibold text-graphite underline">Sair e continuar depois</button>
      </p>
    </AuthLayout>
  );
}
