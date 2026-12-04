import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { TermsGate } from "@/components/auth/TermsGate";
import { canAccessPath } from "@/lib/navigation";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return null;
  // Guarda de onde veio (ex.: link de convite da turma) para voltar depois do login.
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  // Sem o aceite da versão vigente dos Termos (LGPD), nada do app abre.
  if (!user.termsCurrent) return <TermsGate />;

  // Tela de outro perfil (ex.: professor no cronograma do aluno): volta à visão geral.
  if (!canAccessPath(location.pathname, user.accountType)) return <Navigate to="/app" replace />;

  return <>{children}</>;
}
