import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Check, Copy, Gift, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ApiError, apiApproveTrial, apiListTrials, apiRejectTrial, type TrialApproval, type TrialRequestRow } from "@/lib/api";
import { getAccessToken } from "@/lib/auth";

const STATUS_LABEL: Record<TrialRequestRow["status"], string> = { PENDING: "Aguardando", APPROVED: "Aprovado", REJECTED: "Recusado" };
const date = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/** (Admin) Pedidos de teste grátis: aprovar cria a conta com 1 mês de Premium e manda o link por e-mail. */
export function TrialRequestsAdmin() {
  const [rows, setRows] = useState<TrialRequestRow[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, TrialApproval>>({});
  const [copied, setCopied] = useState<string | null>(null);

  async function load() {
    try {
      setRows(await apiListTrials(getAccessToken() ?? ""));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível carregar os pedidos.");
    }
  }
  useEffect(() => void load(), []);

  async function act(row: TrialRequestRow, action: "approve" | "reject") {
    if (action === "reject" && !window.confirm(`Recusar o pedido de ${row.firstName} ${row.lastName}?`)) return;
    setBusy(row.id);
    setError("");
    try {
      const token = getAccessToken() ?? "";
      if (action === "approve") {
        const result = await apiApproveTrial(token, row.id);
        setResults((current) => ({ ...current, [row.id]: result }));
      } else {
        await apiRejectTrial(token, row.id);
      }
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível concluir agora.");
    } finally {
      setBusy(null);
    }
  }

  async function copy(id: string, url: string) {
    await navigator.clipboard.writeText(url);
    setCopied(id);
    setTimeout(() => setCopied(null), 2500);
  }

  const pending = rows?.filter((row) => row.status === "PENDING").length ?? 0;

  return (
    <main className="min-h-screen bg-surface-card px-4 py-8 text-graphite sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link to="/app/perfil" className="inline-flex items-center gap-1 text-sm font-semibold"><ArrowLeft size={15} />Meu perfil</Link>
        <h1 className="mt-6 flex items-center gap-2 text-2xl font-bold"><Gift size={22} />Pedidos de teste grátis</h1>
        <p className="mt-1 text-sm text-graphite-500">
          Aprovar cria a conta com 1 mês de Premium e manda ao e-mail o link para criar a senha (vale 7 dias). Página pública:{" "}
          <Link to="/teste-gratis" className="font-semibold underline">/teste-gratis</Link>.
        </p>
        {error ? <p role="alert" className="mt-4 rounded-xl bg-alert/5 p-3 text-sm text-alert">{error}</p> : null}
        {!rows && !error ? <p role="status" className="mt-6">Carregando…</p> : null}
        {rows?.length === 0 ? <p className="mt-6 rounded-2xl border bg-white p-6">Nenhum pedido ainda.</p> : null}
        {rows?.length ? <p className="mt-6 text-sm font-semibold">{pending} aguardando análise</p> : null}

        <ul className="mt-3 space-y-3">
          {rows?.map((row) => {
            const result = results[row.id];
            return (
              <li key={row.id} className="rounded-2xl border border-surface-line bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold">{row.firstName} {row.lastName}</p>
                    <p className="text-sm text-graphite-500">{row.email}</p>
                    <p className="mt-1 text-xs text-graphite-500">
                      {row.role === "TEACHER" ? `Professor · ${row.subject ?? "sem matéria"}` : "Aluno"} · pedido em {date(row.createdAt)} · origem {row.source}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${row.status === "PENDING" ? "bg-primary/15 text-primary-700" : row.status === "APPROVED" ? "bg-success/10 text-success" : "bg-graphite/5 text-graphite-500"}`}>
                    {STATUS_LABEL[row.status]}
                  </span>
                </div>

                {row.status === "PENDING" ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button type="button" onClick={() => void act(row, "approve")} disabled={busy !== null}>
                      {busy === row.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                      Aprovar e enviar acesso
                    </Button>
                    <Button type="button" variant="outline" onClick={() => void act(row, "reject")} disabled={busy !== null}>
                      <X className="h-4 w-4" />Recusar
                    </Button>
                  </div>
                ) : null}

                {result ? (
                  <div role="status" className="mt-4 rounded-xl border border-success/20 bg-success/5 p-3 text-sm">
                    <p>{result.linkExpiresAt ? "Conta criada" : "Conta que já existia liberada"} com Premium até {date(result.accessUntil)}.</p>
                    {result.emailSent ? (
                      <p className="mt-1">O link de acesso foi enviado para o e-mail da pessoa.</p>
                    ) : (
                      <>
                        <p className="mt-1 font-semibold text-alert">O e-mail não saiu (envio de e-mails desligado ou com erro).</p>
                        <p className="mt-1">Envie este link à pessoa por outro meio. {result.linkExpiresAt ? `Ele vale até ${date(result.linkExpiresAt)} e só uma vez:` : "Ela entra com a conta que já criou:"}</p>
                        <div className="mt-2 flex gap-2">
                          <input readOnly value={result.accessUrl} className="h-10 min-w-0 flex-1 rounded-lg border border-surface-line bg-white px-3 text-xs" onFocus={(e) => e.target.select()} />
                          <Button type="button" variant="outline" onClick={() => void copy(row.id, result.accessUrl ?? "")}>
                            <Copy className="h-4 w-4" />{copied === row.id ? "Copiado" : "Copiar"}
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
