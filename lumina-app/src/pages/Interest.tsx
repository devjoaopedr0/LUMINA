import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpen, CheckCircle2, GraduationCap, LoaderCircle } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ApiError, apiRegisterInterest } from "@/lib/api";
import { cn } from "@/lib/utils";

type Role = "STUDENT" | "TEACHER";

const ROLES: { value: Role; label: string; icon: typeof GraduationCap }[] = [
  { value: "STUDENT", label: "Sou aluno", icon: GraduationCap },
  { value: "TEACHER", label: "Sou professor", icon: BookOpen },
];

/** Página aberta pelo QR code: guarda nome, e-mail e se é aluno ou professor. */
export function Interest() {
  const [params] = useSearchParams();
  const source = /^[a-z0-9-]{1,40}$/.test(params.get("origem") ?? "") ? params.get("origem")! : "site";
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!role) return setError("Escolha se você é aluno ou professor.");
    if (!consent) return setError("Marque a autorização para continuar.");
    setBusy(true);
    setError("");
    try {
      await apiRegisterInterest({ name, email, role, consent: true, source, ...(website ? { website } : {}) });
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível enviar agora. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthLayout title="Prontinho!" subtitle="Recebemos seus dados.">
        <div role="status" className="rounded-xl border border-success/20 bg-success/5 p-4 text-sm text-graphite">
          <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4 text-success" />Obrigado, {name.split(" ")[0]}!</p>
          <p className="mt-2">Vamos te avisar por e-mail assim que a Lumina estiver liberada para {role === "TEACHER" ? "professores" : "alunos"}.</p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Quero conhecer a Lumina" subtitle="Deixe seu contato e avisamos quando o seu acesso estiver liberado.">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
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

        <div>
          <label htmlFor="interest-name" className="mb-1.5 block text-sm font-medium text-graphite">Nome</label>
          <Input id="interest-name" autoComplete="name" placeholder="Seu nome" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        </div>
        <div>
          <label htmlFor="interest-email" className="mb-1.5 block text-sm font-medium text-graphite">E-mail</label>
          <Input id="interest-email" type="email" autoComplete="email" inputMode="email" placeholder="seunome@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} />
        </div>

        {/* Só robôs preenchem este campo. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
          <label htmlFor="interest-website">Site</label>
          <input id="interest-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>

        <label className="flex items-start gap-3 text-sm text-graphite-500">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-primary-600" />
          <span>
            Aceito que a Lumina guarde meu nome e e-mail para me avisar sobre o lançamento e o acesso à plataforma. Veja a{" "}
            <Link to="/privacidade" className="font-semibold text-graphite underline">Política de Privacidade</Link>.
          </span>
        </label>

        {error ? <p role="alert" className="rounded-xl bg-alert/5 p-3 text-sm text-alert">{error}</p> : null}

        <Button type="submit" disabled={busy}>
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
          {busy ? "Enviando…" : "Quero ser avisado"}
        </Button>
      </form>
    </AuthLayout>
  );
}
