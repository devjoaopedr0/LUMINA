import { useState } from "react";
import { Download, Gift, LoaderCircle, QrCode } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError, apiDownloadInterest } from "@/lib/api";
import { getAccessToken } from "@/lib/auth";

/** (Admin) Baixa em JSON quem deixou o contato pelo QR code. */
export function InterestExportCard() {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user?.accountType !== "ADMIN") return null;

  async function download() {
    setBusy(true);
    setError("");
    try {
      const { url, fileName } = await apiDownloadInterest(getAccessToken() ?? "");
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível baixar a lista agora.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mt-6 bg-white">
      <h2 className="flex items-center gap-2 font-semibold text-graphite"><QrCode className="h-4 w-4 text-primary-700" />Interessados do QR code</h2>
      <p className="mt-1 text-sm text-graphite-500">Nome, e-mail, se é aluno ou professor e a autorização de cada pessoa, em JSON.</p>
      {error ? <p role="alert" className="mt-4 rounded-xl bg-alert/5 p-3 text-sm text-alert">{error}</p> : null}
      <div className="mt-4">
        <Button type="button" variant="outline" onClick={() => void download()} disabled={busy}>
          {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {busy ? "Preparando…" : "Baixar interessados"}
        </Button>
        <Link to="/app/testes" className="ml-3 inline-flex items-center gap-1.5 text-sm font-semibold text-graphite underline">
          <Gift className="h-4 w-4 text-primary-700" />Pedidos de teste grátis
        </Link>
      </div>
    </Card>
  );
}
