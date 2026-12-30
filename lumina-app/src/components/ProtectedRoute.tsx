import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { TermsGate } from "@/components/auth/TermsGate";
import { canAccessPath } from "@/lib/navigation";
import { SIGNUP_PATH } from "@/lib/signup-flow";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading, connectionError, retrySession } = useAuth();
  const location = useLocation();

  if (loading) return null;
  // Sessão guardada, mas a API não respondeu: oferece tentar de novo em vez de mandar ao login.
  if (!user && connectionError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface px-6 text-center">
        <p className="text-lg font-semibold text-graphite">Não conseguimos falar com a Lumina agora.</p>
        <p className="max-w-sm text-sm text-graphite-500">Você continua conectado. Verifique a internet e tente de novo.</p>
        <button type="button" onClick={retrySession} className="rounded-full bg-graphite px-5 py-2.5 text-sm font-semibold text-white">Tentar de novo</button>
      </div>
    );
  }
  // Guarda de onde veio (ex.: link de convite da turma) para voltar depois do login.
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  // Sem o aceite da versão vigente dos Termos (LGPD), nada do app abre.
  if (!user.termsCurrent) return <TermsGate />;

  // Cadastro pela metade (ex.: pagamento pendente): retoma da etapa em que parou.
  if (user.signupStep && location.pathname.startsWith('/app')) return <Navigate to={SIGNUP_PATH} replace />;

  // Tela de outro perfil (ex.: professor no cronograma do aluno): volta à visão geral.
  if (!canAccessPath(location.pathname, user.accountType)) return <Navigate to="/app" replace />;

  return <>{children}</>;
}
