import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpen, CheckCircle2, Gift, GraduationCap, LoaderCircle } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ApiError, apiRequestTrial } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useSignupProfiles } from "@/lib/use-signup-profiles";
import { TEACHER_SUBJECTS } from "@/lib/teacher-subjects";

type Role = "STUDENT" | "TEACHER";

const ROLES: { value: Role; label: string; icon: typeof GraduationCap }[] = [
  { value: "STUDENT", label: "Sou aluno", icon: GraduationCap },
  { value: "TEACHER", label: "Sou professor", icon: BookOpen },
];

/**
 * Pedido de teste grátis: 1 mês de Premium. A administração aprova e a Lumina
 * manda para o e-mail o link em que a pessoa cria a senha (o login é o e-mail).
 */
export function TrialSignup() {
  const [params] = useSearchParams();
  const source = /^[a-z0-9-]{1,40}$/.test(params.get("origem") ?? "") ? params.get("origem")! : "site";
  const canPick = useSignupProfiles().includes("TEACHER");
  const [picked, setRole] = useState<Role | null>(null);
  const role = canPick ? picked : "STUDENT";
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!role) return setError("Escolha se você é aluno ou professor.");
    if (role === "TEACHER" && !subject) return setError("Escolha a matéria que você leciona.");
    if (!consent) return setError("Marque a autorização para continuar.");
    setBusy(true);
    setError("");
    try {
      await apiRequestTrial({
        firstName,
        lastName,
        email,
        role,
        ...(role === "TEACHER" ? { subject } : {}),
        consent: true,
        source,
        ...(website ? { website } : {}),
      });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível enviar agora. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthLayout title="Pedido recebido!" subtitle="Agora é com a gente.">
        <div role="status" className="rounded-xl border border-success/20 bg-success/5 p-4 text-sm text-graphite">
          <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4 text-success" />Obrigado, {firstName.trim().split(" ")[0]}!</p>
          <p className="mt-2">
            Quando o seu teste for liberado, você recebe em <strong>{email.trim().toLowerCase()}</strong> o link para criar sua senha.
            Seu login será esse e-mail, com 1 mês de Premium grátis.
          </p>
          <p className="mt-2 text-graphite-500">Não chegou? Confira a caixa de spam ou promoções.</p>
        </div>
        <p className="mt-6 text-center text-sm text-graphite-500">
          Já tem conta? <Link to="/login" className="font-semibold text-graphite hover:text-primary-600">Entrar</Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Teste a Lumina por 1 mês, grátis" subtitle="Ninguém deveria estudar no escuro. Peça seu acesso e estude com direção.">
      <div className="mb-6 flex items-start gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-sm text-graphite">
        <Gift className="mt-0.5 h-5 w-5 shrink-0 text-primary-700" />
        <p>
          <strong>Premium completo por 1 mês</strong>, sem cartão e sem cobrança no fim. Depois, sua conta continua no plano Gratuito.
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {canPick ? (
          <fieldset>
            <legend className="mb-1.5 block text-sm font-medium text-graphite">Você é</legend>
            <div className="grid grid-cols-2 gap-3">
              {ROLES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={role === option.value}
                  onClick={() => setRole(option.value)}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-xl border bg-white p-4 text-sm font-semibold text-graphite transition-colors",
                    role === option.value ? "border-primary-600 ring-2 ring-primary/30" : "border-surface-line hover:border-primary-600",
                  )}
                >
                  <option.icon className="h-4 w-4 text-primary-700" />
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="trial-first-name" className="mb-1.5 block text-sm font-medium text-graphite">Nome</label>
            <Input id="trial-first-name" autoComplete="given-name" placeholder="Seu nome" value={firstName} onChange={(e) => setFirstName(e.target.value)} required maxLength={60} />
          </div>
          <div>
            <label htmlFor="trial-last-name" className="mb-1.5 block text-sm font-medium text-graphite">Sobrenome</label>
            <Input id="trial-last-name" autoComplete="family-name" placeholder="Seu sobrenome" value={lastName} onChange={(e) => setLastName(e.target.value)} required maxLength={60} />
          </div>
        </div>

        <div>
          <label htmlFor="trial-email" className="mb-1.5 block text-sm font-medium text-graphite">E-mail</label>
          <Input id="trial-email" type="email" autoComplete="email" inputMode="email" placeholder="seunome@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
          <p className="mt-1.5 text-xs text-graphite-500">Será o seu login. O link de acesso chega aqui.</p>
        </div>

        {role === "TEACHER" ? (
          <div>
            <label htmlFor="trial-subject" className="mb-1.5 block text-sm font-medium text-graphite">Matéria que você leciona</label>
            <select id="trial-subject" required value={subject} onChange={(e) => setSubject(e.target.value)} className="h-12 w-full rounded-xl border border-surface-line bg-white px-4 text-sm text-graphite">
              <option value="">Escolha sua matéria</option>
              {TEACHER_SUBJECTS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
        ) : null}

        {/* Só robôs preenchem este campo. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
          <label htmlFor="trial-website">Site</label>
          <input id="trial-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>

        <label className="flex items-start gap-3 text-sm text-graphite-500">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary-600" />
          <span>
            Aceito que a Lumina use meu nome e e-mail para analisar o pedido e enviar o meu acesso. Veja a{" "}
            <Link to="/privacidade" className="font-semibold text-graphite underline">Política de Privacidade</Link>. Os{" "}
            <Link to="/termos" className="font-semibold text-graphite underline">Termos de Uso</Link> são aceitos no primeiro acesso.
          </span>
        </label>

        {error ? <p role="alert" className="rounded-xl bg-alert/5 p-3 text-sm text-alert">{error}</p> : null}

        <Button type="submit" disabled={busy}>
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
          {busy ? "Enviando…" : "Quero meu mês grátis"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-graphite-500">
        Já tem conta? <Link to="/login" className="font-semibold text-graphite hover:text-primary-600">Entrar</Link>
      </p>
    </AuthLayout>
  );
}
