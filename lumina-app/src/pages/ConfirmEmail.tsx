import { Navigate } from "react-router-dom";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { EmailCodeForm } from "@/components/auth/EmailCodeForm";
import { useAuth } from "@/contexts/AuthContext";
import { SIGNUP_PATH } from "@/lib/signup-flow";

/** Confirmação avulsa, para contas anteriores ao cadastro em etapas. No
 * cadastro novo, o código é a etapa /cadastro/email. */
export function ConfirmEmail() {
  const { user } = useAuth();
  if (user?.signupStep) return <Navigate to={SIGNUP_PATH} replace />;
  if (user?.emailVerified) return <Navigate to="/app" replace />;

  return (
    <AuthLayout title="Confirme seu e-mail" subtitle={`Enviamos um código de 6 dígitos para ${user?.email ?? "seu e-mail"}.`}>
      <EmailCodeForm />
    </AuthLayout>
  );
}
