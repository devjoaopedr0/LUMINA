import { useState, type FormEvent } from "react";
import { Download, LoaderCircle, ShieldCheck, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import { ApiError, apiDeleteAccount, apiDownloadMyData } from "@/lib/api";
import { getAccessToken } from "@/lib/auth";

const CONFIRMATION = "EXCLUIR";
const STUDENTS = ["STUDENT_INDEPENDENT", "STUDENT_INSTITUTION"];

/** Direitos da LGPD: cópia dos dados e exclusão da conta (alunos). */
export function AccountDataCard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [downloading, setDownloading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  if (!user) return null;
  const isStudent = STUDENTS.includes(user.accountType);

  async function download() {
    setDownloading(true);
    setError("");
    try {
      const { url, fileName } = await apiDownloadMyData(getAccessToken() ?? "");
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível baixar seus dados agora.");
    } finally {
      setDownloading(false);
    }
  }

  async function remove(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleting(true);
    setError("");
    try {
      await apiDeleteAccount(getAccessToken() ?? "", { confirmation, ...(user?.hasPassword ? { password } : {}) });
      logout();
      navigate("/", { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível excluir a conta agora.");
      setDeleting(false);
    }
  }

  return (
    <Card className="mt-6 bg-white">
      <h2 className="flex items-center gap-2 font-semibold text-graphite"><ShieldCheck className="h-4 w-4 text-primary-700" />Seus dados</h2>
      <p className="mt-1 text-sm text-graphite-500">
        Baixe uma cópia do que a Lumina guarda sobre você, em formato JSON. Fotos e PDFs enviados não entram no arquivo.
      </p>
      {error ? <p role="alert" className="mt-4 rounded-xl bg-alert/5 p-3 text-sm text-alert">{error}</p> : null}
      <div className="mt-4">
        <Button type="button" variant="outline" onClick={() => void download()} disabled={downloading}>
          {downloading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {downloading ? "Preparando…" : "Baixar meus dados"}
        </Button>
      </div>

      <div className="mt-6 border-t border-surface-line pt-5">
        <h3 className="text-sm font-semibold text-graphite">Excluir conta</h3>
        {!isStudent ? (
          <p className="mt-1 text-sm text-graphite-500">
            Contas de professor, coordenação, direção e administração têm turmas e conteúdos de outras pessoas. Para encerrar, fale com o atendimento da Lumina.
          </p>
        ) : !confirming ? (
          <>
            <p className="mt-1 text-sm text-graphite-500">
              Apaga seu perfil, redações, cadernos, flashcards, cronograma e mensagens. Suas respostas nas turmas continuam com o professor, sem o seu nome. <strong>Não pode ser desfeito.</strong>
            </p>
            <Button type="button" variant="ghost" className="mt-3 text-alert hover:bg-alert/5" onClick={() => setConfirming(true)}>
              <Trash2 className="h-4 w-4" />Quero excluir minha conta
            </Button>
          </>
        ) : (
          <form onSubmit={remove} className="mt-3 grid gap-3 rounded-xl border border-alert/30 bg-alert/5 p-4">
            <p className="text-sm text-graphite">
              Antes, baixe seus dados se quiser guardá-los. Se tiver assinatura paga, cancele em "Meu plano". Para confirmar, digite <strong>{CONFIRMATION}</strong>.
            </p>
            <label className="text-sm">
              Confirmação
              <Input className="mt-1" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" aria-describedby="confirmacao-exclusao" />
            </label>
            {user.hasPassword ? (
              <label className="text-sm">
                Sua senha
                <Input className="mt-1" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              </label>
            ) : null}
            <p id="confirmacao-exclusao" className="text-xs text-graphite-500">Seus registros de acesso (data, hora e IP) ficam guardados por 6 meses, como exige a lei.</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                className="bg-alert text-white hover:bg-alert/90"
                disabled={deleting || confirmation.trim().toUpperCase() !== CONFIRMATION || (user.hasPassword && !password)}
              >
                {deleting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                {deleting ? "Excluindo…" : "Excluir minha conta"}
              </Button>
              <Button type="button" variant="outline" disabled={deleting} onClick={() => { setConfirming(false); setConfirmation(""); setPassword(""); setError(""); }}>
                Cancelar
              </Button>
            </div>
          </form>
        )}
      </div>
    </Card>
  );
}
