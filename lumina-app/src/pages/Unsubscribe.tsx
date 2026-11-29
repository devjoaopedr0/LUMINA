import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { Button } from "@/components/ui/Button";
import { ApiError, apiUnsubscribe } from "@/lib/api";

/**
 * Descadastro pelo link do e-mail, sem login. Pede um clique porque antivírus
 * e programas de e-mail abrem os links sozinhos.
 */
export function Unsubscribe() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string[] | null>(null);

  async function unsubscribe(all: boolean) {
    setBusy(true);
    setError("");
    try {
      setDone((await apiUnsubscribe(token, all)).unsubscribed);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível concluir agora. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthLayout title="Pronto" subtitle="Suas preferências de e-mail foram atualizadas.">
        <div role="status" className="rounded-xl border border-success/20 bg-success/5 p-4 text-sm text-graphite">
          <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4 text-success" />Você não vai mais receber:</p>
          <ul className="mt-2 list-disc pl-6">{done.map((label) => <li key={label}>{label}</li>)}</ul>
        </div>
        <p className="mt-4 text-sm text-graphite-500">
          Se mudar de ideia, é só ajustar em <Link to="/app/perfil" className="font-semibold underline">Meu perfil</Link>.
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Descadastrar e-mails" subtitle="Escolha o que você não quer mais receber da Lumina.">
      {error || !token ? (
        <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-alert/20 bg-alert/5 p-3 text-sm text-alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error || "O link está incompleto. Abra de novo o link que está no e-mail."}
        </p>
      ) : null}
      <div className="flex flex-col gap-3">
        <Button size="lg" disabled={busy || !token} onClick={() => void unsubscribe(false)}>Parar de receber este tipo de e-mail</Button>
        <Button size="lg" variant="outline" disabled={busy || !token} onClick={() => void unsubscribe(true)}>Parar todos os e-mails opcionais</Button>
      </div>
      <p className="mt-4 text-sm text-graphite-500">E-mails de segurança, acesso à conta e pagamentos continuam sendo enviados.</p>
    </AuthLayout>
  );
}
