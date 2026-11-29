import { useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { ApiError, apiGetEmailPreferences, apiUpdateEmailPreferences } from "@/lib/api";
import { getAccessToken } from "@/lib/auth";
import { EMAIL_PREFERENCE_GROUPS, type EmailPreferences } from "@/lib/email-preferences";

/** Cada opção é salva na hora. Os e-mails essenciais não têm opção. */
export function EmailPreferencesCard() {
  const [preferences, setPreferences] = useState<EmailPreferences | null>(null);
  const [saving, setSaving] = useState<keyof EmailPreferences | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    apiGetEmailPreferences(getAccessToken() ?? "")
      .then((value) => active && setPreferences(value))
      .catch((e: unknown) => active && setError(e instanceof ApiError ? e.message : "Não foi possível carregar as preferências de e-mail."));
    return () => {
      active = false;
    };
  }, []);

  async function change(key: keyof EmailPreferences, value: boolean) {
    setSaving(key);
    setError("");
    setSaved(false);
    try {
      setPreferences(await apiUpdateEmailPreferences(getAccessToken() ?? "", { [key]: value }));
      setSaved(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Não foi possível salvar. Tente de novo.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <Card className="mt-6 bg-white">
      <h2 className="flex items-center gap-2 font-semibold text-graphite"><Mail className="h-4 w-4 text-primary-700" />Preferências de e-mail</h2>
      <p className="mt-1 text-sm text-graphite-500">
        E-mails de segurança, acesso à conta e pagamentos são sempre enviados, porque você precisa deles para usar a conta.
      </p>
      {error ? <p role="alert" className="mt-4 rounded-xl bg-alert/5 p-3 text-sm text-alert">{error}</p> : null}
      {!preferences && !error ? <p role="status" className="mt-4 text-sm text-graphite-500">Carregando…</p> : null}
      {preferences
        ? EMAIL_PREFERENCE_GROUPS.map((group) => (
            <fieldset key={group.title} className="mt-5" disabled={saving !== null}>
              <legend className="text-xs font-bold uppercase tracking-wider text-graphite-400">{group.title}</legend>
              {group.options.map(({ key, label, description }) => (
                <label key={key} className="mt-3 flex items-start gap-3 text-sm">
                  <input type="checkbox" className="mt-1" checked={preferences[key]} onChange={(event) => void change(key, event.target.checked)} />
                  <span>
                    <span className="font-semibold text-graphite">{label}</span>
                    <span className="block text-graphite-500">{description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ))
        : null}
      <p role="status" className="mt-4 min-h-5 text-sm text-success">{saved ? "Preferências salvas." : ""}</p>
    </Card>
  );
}
