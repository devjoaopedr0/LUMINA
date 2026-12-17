import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  GraduationCap,
  Building2,
  BookOpen,
} from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { GoogleSignIn } from "@/components/auth/GoogleButton";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { MAX_TEACHER_SUBJECTS, TEACHER_SUBJECTS } from "@/lib/teacher-subjects";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError } from "@/lib/api";
import { EMAIL_PATTERN } from "@/lib/utils";

import { StudyTrackPicker } from "@/components/StudyTrackPicker";
import type { StudyTrack } from "@/lib/study-tracks";
type AccountType = "aluno" | "professor" | "instituicao";

const ACCOUNT_TYPES: {
  value: AccountType;
  icon: typeof GraduationCap;
  title: string;
  description: string;
}[] = [
  {
    value: "aluno",
    icon: GraduationCap,
    title: "Sou aluno",
    description: "Quero estudar e me preparar para o vestibular com a LuminIA.",
  },
  {
    value: "professor",
    icon: BookOpen,
    title: "Sou professor",
    description: "Quero criar questões da minha matéria e temas de redação.",
  },
  {
    value: "instituicao",
    icon: Building2,
    title: "Sou instituição",
    description: "Quero licenciar a Lumina para minha instituição.",
  },
];

export function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [accountType, setAccountType] = useState<AccountType | null>(null);

  const [firstName, setFirstName] = useState("");
  const [teacherSubjects, setTeacherSubjects] = useState<string[]>([]);
  const [studyTracks, setStudyTracks] = useState<StudyTrack[]>([]);
  const [studyTrackOther, setStudyTrackOther] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [institutionName, setInstitutionName] = useState("");
  const [institutionEmail, setInstitutionEmail] = useState("");
  const [institutionPhone, setInstitutionPhone] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isInstitution = accountType === "instituicao";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (isInstitution) {
      if (!institutionName.trim()) {
        setError("Informe o nome da instituição.");
        return;
      }
      if (!EMAIL_PATTERN.test(institutionEmail)) {
        setError("Digite um e-mail institucional válido.");
        return;
      }
    }
    if (!EMAIL_PATTERN.test(email)) {
      setError("Digite um e-mail válido, por exemplo: nome@gmail.com.");
      return;
    }
    if (confirmEmail !== email) {
      setError("Os e-mails não conferem.");
      return;
    }
    if (password.length < 8) {
      setError("Sua senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("As senhas não conferem.");
      return;
    }
    if (accountType === 'professor' && !teacherSubjects.length) {
      setError('Escolha pelo menos uma matéria antes de criar a conta.'); return;
    }
    if (accountType === 'aluno' && !studyTracks.length) {
      setError('Escolha pelo menos um vestibular que você quer trilhar agora.'); return;
    }

    if (!acceptTerms) {
      setError('Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.'); return;
    }

    setSubmitting(true);
    try {
      const newUser = isInstitution
        ? await signup({
            firstName,
            lastName,
            username,
            email,
            password,
            acceptTerms: true,
            institution: {
              name: institutionName.trim(),
              email: institutionEmail.trim(),
              phone: institutionPhone.trim() || undefined,
            },
          })
        : await signup({
            firstName,
            lastName,
            username,
            email,
            password,
            acceptTerms: true,
            accountType: accountType === 'professor' ? 'TEACHER' : 'STUDENT_INDEPENDENT',
            ...(accountType === 'professor' ? { teacherSubjects } : {}),
            ...(accountType === 'aluno' && studyTracks.length ? { studyTracks, ...(studyTracks.includes('OUTRO') && studyTrackOther.trim() ? { studyTrackOther: studyTrackOther.trim() } : {}) } : {}),
          });
      // Conta recém-criada nasce com e-mail não verificado: segue para a tela
      // de confirmação (código de 6 dígitos). Quem já tem e-mail verificado
      // (ex: futuro login social) vai direto ao app.
      navigate(newUser.emailVerified ? "/app" : "/confirmar-email", { replace: true });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível criar sua conta agora. Verifique sua conexão e tente de novo."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (!accountType) {
    return (
      <AuthLayout
        title="Como você vai usar a Lumina?"
        subtitle="Isso nos ajuda a personalizar sua experiência desde o início."
      >
        <div className="flex flex-col gap-4">
          {ACCOUNT_TYPES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setAccountType(option.value)}
              className="group flex items-start gap-4 rounded-2xl border border-surface-line bg-white p-5 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-primary-600 hover:shadow-[0_20px_40px_-20px_rgba(31,41,55,0.15)]"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-graphite/5 text-graphite transition-colors group-hover:bg-primary group-hover:text-graphite">
                <option.icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-base font-semibold text-graphite">{option.title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-graphite-500">
                  {option.description}
                </span>
              </span>
            </button>
          ))}
        </div>

        <p className="mt-8 text-center text-sm text-graphite-500">
          Já tem uma conta?{" "}
          <Link to="/login" className="font-semibold text-graphite hover:text-primary-600">
            Entrar
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={accountType === 'instituicao' ? 'Cadastre sua instituição' : accountType === 'professor' ? 'Crie sua conta de professor' : 'Crie sua conta grátis'}
      subtitle={accountType === 'instituicao' ? 'Crie a conta do responsável e licencie a Lumina para sua escola ou cursinho.' : 'Comece agora, sem cartão de crédito.'}
    >
      <button
        type="button"
        onClick={() => setAccountType(null)}
        className="mb-6 flex items-center gap-2 rounded-full border border-surface-line bg-white py-2 pl-2 pr-4 text-xs font-semibold text-graphite-500 transition-colors hover:text-graphite"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-graphite/5">
          <ArrowLeft className="h-3.5 w-3.5" />
        </span>
        <GraduationCap className="h-3.5 w-3.5 text-primary-600" />
        {accountType === 'instituicao' ? 'Sou instituição' : accountType === 'professor' ? 'Sou professor' : 'Sou aluno'}
        <span className="text-graphite-400">· trocar</span>
      </button>

      {/* Pelo Google a conta nasce como aluno independente; professor e instituição usam o formulário. */}
      {accountType === 'aluno' ? <GoogleSignIn label="Criar conta com Google" /> : null}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {accountType === 'aluno' ? <StudyTrackPicker idPrefix="cadastro" value={studyTracks} other={studyTrackOther} onChange={setStudyTracks} onOtherChange={setStudyTrackOther} /> : null}
        {accountType === 'professor' ? (
          <fieldset>
            <legend className="mb-1.5 block text-sm font-medium text-graphite">Matérias que você leciona</legend>
            <p className="mb-3 text-xs text-graphite-500">Marque até {MAX_TEACHER_SUBJECTS}. A primeira marcada é a principal.</p>
            <div className="flex flex-wrap gap-2">
              {TEACHER_SUBJECTS.map((subject) => {
                const checked = teacherSubjects.includes(subject);
                const full = !checked && teacherSubjects.length >= MAX_TEACHER_SUBJECTS;
                return (
                  <label key={subject} className={`flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition ${checked ? 'border-primary bg-primary-50 font-semibold text-graphite' : 'border-surface-line bg-white text-graphite-600'} ${full ? 'cursor-not-allowed opacity-50' : ''}`}>
                    <input type="checkbox" checked={checked} disabled={full} onChange={() => setTeacherSubjects((list) => (list.includes(subject) ? list.filter((s) => s !== subject) : [...list, subject]))} className="h-4 w-4 accent-graphite" />
                    {subject}
                  </label>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-graphite-500">Suas questões ficarão no seu espaço pessoal até serem revisadas para publicação.</p>
          </fieldset>
        ) : null}
        {isInstitution ? (
          <section aria-label="Dados da instituição" className="space-y-4 rounded-2xl border border-surface-line bg-surface-card p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-graphite-400">Dados da instituição</p>
            <div>
              <label htmlFor="institution-name" className="mb-1.5 block text-sm font-medium text-graphite">Nome da instituição</label>
              <Input id="institution-name" type="text" placeholder="Ex.: Colégio Monte Alto" value={institutionName} onChange={(e) => setInstitutionName(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="institution-email" className="mb-1.5 block text-sm font-medium text-graphite">E-mail institucional</label>
              <Input id="institution-email" type="email" placeholder="contato@instituicao.com.br" value={institutionEmail} onChange={(e) => setInstitutionEmail(e.target.value)} required />
              <p className="mt-1.5 text-xs text-graphite-500">Identifica sua instituição na plataforma. Pode ser diferente do e-mail do responsável.</p>
            </div>
            <div>
              <label htmlFor="institution-phone" className="mb-1.5 block text-sm font-medium text-graphite">Telefone <span className="font-normal text-graphite-400">(opcional)</span></label>
              <Input id="institution-phone" type="tel" placeholder="(11) 99999-0000" value={institutionPhone} onChange={(e) => setInstitutionPhone(e.target.value)} />
            </div>
          </section>
        ) : null}
        {isInstitution ? <p className="text-xs font-semibold uppercase tracking-wide text-graphite-400">Dados do responsável</p> : null}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="firstName" className="mb-1.5 block text-sm font-medium text-graphite">
              Nome
            </label>
            <Input
              id="firstName"
              type="text"
              autoComplete="given-name"
              placeholder="Seu nome"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="lastName" className="mb-1.5 block text-sm font-medium text-graphite">
              Sobrenome
            </label>
            <Input
              id="lastName"
              type="text"
              autoComplete="family-name"
              placeholder="Seu sobrenome"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-graphite">
            Nome de usuário
          </label>
          <Input
            id="username"
            type="text"
            autoComplete="username"
            placeholder="seu.usuario"
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            required
          />
        </div>

        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-graphite">
            E-mail
          </label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="seunome@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="confirm-email" className="mb-1.5 block text-sm font-medium text-graphite">
            Confirmar e-mail
          </label>
          <Input
            id="confirm-email"
            type="email"
            autoComplete="email"
            placeholder="digite o e-mail novamente"
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-graphite">
            Senha
          </label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="pr-11"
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
        </div>

        <div>
          <label htmlFor="confirm-password" className="mb-1.5 block text-sm font-medium text-graphite">
            Confirmar senha
          </label>
          <Input
            id="confirm-password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </div>

        <label className="flex items-start gap-3 text-sm text-graphite-500">
          <input
            type="checkbox"
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-graphite"
          />
          <span>
            Li e concordo com os{" "}
            <Link to="/termos" target="_blank" className="font-semibold text-graphite underline hover:text-primary-600">Termos de Uso</Link>{" "}
            e a{" "}
            <Link to="/privacidade" target="_blank" className="font-semibold text-graphite underline hover:text-primary-600">Política de Privacidade</Link>.
          </span>
        </label>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-alert/20 bg-alert/5 p-3 text-sm text-alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl border border-success/20 bg-success/5 p-3 text-xs text-graphite-500">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
          <span>Grátis para começar. Sem cartão de crédito. Cancele quando quiser.</span>
        </div>

        <Button type="submit" size="lg" className="mt-2 w-full" disabled={submitting}>
          {submitting ? "Criando conta..." : isInstitution ? "Criar conta da instituição" : "Criar minha conta"}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      <p className="mt-8 text-center text-sm text-graphite-500">
        Já tem uma conta?{" "}
        <Link to="/login" className="font-semibold text-graphite hover:text-primary-600">
          Entrar
        </Link>
      </p>
    </AuthLayout>
  );
}
