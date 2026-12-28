import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpen, Building2, Eye, EyeOff, GraduationCap } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { GoogleSignIn } from "@/components/auth/GoogleButton";
import { FormError } from "@/components/signup/FormError";
import { SignupProgress } from "@/components/signup/SignupProgress";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import { useSignupProfiles } from "@/lib/use-signup-profiles";
import { accountErrors, SIGNUP_PATH, signupProgress, suggestUsername, type AccountFields, type SignupProfile } from "@/lib/signup-flow";

const PROFILES: Record<SignupProfile, { icon: typeof GraduationCap; title: string; description: string; heading: string; subtitle: string }> = {
  STUDENT: {
    icon: GraduationCap,
    title: "Sou aluno",
    description: "Quero estudar e me preparar para o vestibular com a LuminIA.",
    heading: "Crie sua conta",
    subtitle: "Primeiro os seus dados. Depois você escolhe o plano e conta o que quer estudar.",
  },
  TEACHER: {
    icon: BookOpen,
    title: "Sou professor",
    description: "Quero criar questões da minha matéria e temas de redação.",
    heading: "Crie sua conta de professor",
    subtitle: "Sem custo para professores. As matérias que você leciona vêm depois.",
  },
  INSTITUTION: {
    icon: Building2,
    title: "Sou instituição",
    description: "Quero licenciar a Lumina para minha instituição.",
    heading: "Crie a conta do responsável",
    subtitle: "Primeiro os seus dados. Os da escola ou cursinho vêm depois.",
  },
};

/** Primeira etapa do cadastro: só os dados da conta. O resto acontece em /cadastro. */
export function Signup() {
  const { user, loading, signup } = useAuth();
  const open = useSignupProfiles();
  const [picked, setProfile] = useState<SignupProfile | null>(null);
  // Com um perfil só, não há o que escolher.
  const canPick = open.length > 1;
  const profile = canPick ? picked : "STUDENT";
  const [fields, setFields] = useState<AccountFields>({ firstName: "", lastName: "", username: "", email: "", password: "", acceptTerms: false });
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading) return null;
  // Acabou de criar a conta, ou já estava dentro.
  if (user) return <Navigate to={user.signupStep ? SIGNUP_PATH : "/app"} replace />;

  function set<K extends keyof AccountFields>(field: K, value: AccountFields[K]) {
    setFields((current) => {
      const next = { ...current, [field]: value };
      if (!usernameEdited && (field === "firstName" || field === "lastName")) next.username = suggestUsername(next.firstName, next.lastName);
      return next;
    });
  }

  // Só reclama depois da primeira tentativa; daí em diante, a mensagem some ao corrigir.
  const errors = checked ? accountErrors(fields) : {};

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setChecked(true);
    const first = Object.keys(accountErrors(fields))[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    setSubmitting(true);
    try {
      await signup({
        firstName: fields.firstName.trim(),
        lastName: fields.lastName.trim(),
        username: fields.username,
        email: fields.email.trim(),
        password: fields.password,
        acceptTerms: true,
        ...(profile === "INSTITUTION" ? { asInstitution: true } : { accountType: profile === "TEACHER" ? "TEACHER" : "STUDENT_INDEPENDENT" }),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível criar sua conta agora. Verifique sua conexão e tente de novo.");
      setSubmitting(false);
    }
  }

  const loginLink = (
    <p className="mt-8 text-center text-sm text-graphite-500">
      Já tem uma conta?{" "}
      <Link to="/login" className="font-semibold text-graphite hover:text-primary-600">
        Entrar
      </Link>
    </p>
  );

  if (!profile) {
    return (
      <AuthLayout title="Como você vai usar a Lumina?" subtitle="O cadastro muda um pouco para cada um.">
        <div className="flex flex-col gap-4">
          {open.map((value) => {
            const option = PROFILES[value];
            return (
              <button
                key={value}
                type="button"
                onClick={() => setProfile(value)}
                className="group flex items-start gap-4 rounded-2xl border border-surface-line bg-white p-5 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-primary-600 hover:shadow-[0_20px_40px_-20px_rgba(31,41,55,0.15)]"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-graphite/5 text-graphite transition-colors group-hover:bg-primary">
                  <option.icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-base font-semibold text-graphite">{option.title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-graphite-500">{option.description}</span>
                </span>
              </button>
            );
          })}
        </div>
        {loginLink}
      </AuthLayout>
    );
  }

  const chosen = PROFILES[profile];
  return (
    <AuthLayout title={chosen.heading} subtitle={chosen.subtitle} top={<SignupProgress {...signupProgress("conta", profile)} />}>
      {canPick ? (
        <button
          type="button"
          onClick={() => setProfile(null)}
          className="mb-6 flex items-center gap-2 rounded-full border border-surface-line bg-white py-2 pl-2 pr-4 text-xs font-semibold text-graphite-500 transition-colors hover:text-graphite"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-graphite/5">
            <ArrowLeft className="h-3.5 w-3.5" />
          </span>
          <chosen.icon className="h-3.5 w-3.5 text-primary-600" />
          {chosen.title}
          <span className="text-graphite-400">· trocar</span>
        </button>
      ) : null}

      {/* Pelo Google a conta nasce como aluno; quem não é troca na etapa do plano. */}
      {profile === "STUDENT" ? <GoogleSignIn label="Criar conta com Google" /> : null}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 min-[400px]:grid-cols-2 min-[400px]:gap-3">
          <Field id="firstName" label="Nome" error={errors.firstName}>
            <Input id="firstName" autoComplete="given-name" placeholder="Seu nome" maxLength={80} value={fields.firstName} onChange={(e) => set("firstName", e.target.value)} {...invalid("firstName", errors.firstName)} />
          </Field>
          <Field id="lastName" label="Sobrenome" error={errors.lastName}>
            <Input id="lastName" autoComplete="family-name" placeholder="Seu sobrenome" maxLength={80} value={fields.lastName} onChange={(e) => set("lastName", e.target.value)} {...invalid("lastName", errors.lastName)} />
          </Field>
        </div>

        <Field id="username" label="Nome de usuário" error={errors.username}>
          <Input
            id="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="seu.usuario"
            maxLength={30}
            value={fields.username}
            onChange={(e) => {
              setUsernameEdited(true);
              set("username", e.target.value.toLowerCase());
            }}
            {...invalid("username", errors.username)}
          />
        </Field>

        <Field id="email" label="E-mail" error={errors.email} hint="Vamos mandar um código para confirmar.">
          <Input id="email" type="email" autoComplete="email" placeholder="seunome@gmail.com" maxLength={254} value={fields.email} onChange={(e) => set("email", e.target.value)} {...invalid("email", errors.email, true)} />
        </Field>

        <Field id="password" label="Senha" error={errors.password} hint="Pelo menos 8 caracteres.">
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={fields.password}
              onChange={(e) => set("password", e.target.value)}
              className="pr-11"
              {...invalid("password", errors.password, true)}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-graphite-400 hover:text-graphite"
              aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </Field>

        <div>
          <label className="flex items-start gap-3 text-sm text-graphite-500">
            <input
              id="acceptTerms"
              type="checkbox"
              checked={fields.acceptTerms}
              onChange={(e) => set("acceptTerms", e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-graphite"
              {...invalid("acceptTerms", errors.acceptTerms)}
            />
            <span>
              Li e concordo com os{" "}
              <Link to="/termos" target="_blank" className="font-semibold text-graphite underline hover:text-primary-600">Termos de Uso</Link>{" "}
              e a{" "}
              <Link to="/privacidade" target="_blank" className="font-semibold text-graphite underline hover:text-primary-600">Política de Privacidade</Link>.
            </span>
          </label>
          {errors.acceptTerms ? <p id="acceptTerms-msg" className="mt-1.5 text-xs text-alert">{errors.acceptTerms}</p> : null}
        </div>

        <FormError>{error}</FormError>

        <Button type="submit" size="lg" className="mt-2 w-full" disabled={submitting}>
          {submitting ? "Criando conta..." : "Criar conta e continuar"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      {profile === "STUDENT" ? (
        <p className="mt-6 text-center text-sm text-graphite-500">
          Quer experimentar antes de assinar?{" "}
          <Link to="/teste-gratis" className="font-semibold text-graphite hover:text-primary-600">
            Peça 1 mês grátis
          </Link>
        </p>
      ) : null}
      {loginLink}
    </AuthLayout>
  );
}

function invalid(id: string, error: string | undefined, hint = false) {
  return { "aria-invalid": Boolean(error), "aria-describedby": error || hint ? `${id}-msg` : undefined };
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-graphite">
        {label}
      </label>
      {children}
      {error || hint ? <p id={`${id}-msg`} className={`mt-1.5 text-xs ${error ? "text-alert" : "text-graphite-500"}`}>{error ?? hint}</p> : null}
    </div>
  );
}
