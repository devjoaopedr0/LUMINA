import { useState, type FormEvent } from 'react';
import { EmailCodeForm } from '@/components/auth/EmailCodeForm';
import { FormError } from '@/components/signup/FormError';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, apiChangeSignupEmail } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';

/** Código do e-mail, com a saída para quem digitou o endereço errado. */
export function EmailStep() {
  const { user, replaceUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      replaceUser(await apiChangeSignupEmail(getAccessToken() ?? '', email.trim()));
      setEditing(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível trocar o e-mail agora. Tente de novo.');
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <form onSubmit={save} className="flex flex-col gap-4">
        <div>
          <label htmlFor="new-email" className="mb-1.5 block text-sm font-medium text-graphite">E-mail correto</label>
          <Input id="new-email" type="email" autoComplete="email" autoFocus required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <FormError>{error}</FormError>
        <Button type="submit" size="lg" className="w-full" disabled={saving}>{saving ? 'Enviando...' : 'Trocar e enviar novo código'}</Button>
        <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Voltar</Button>
      </form>
    );
  }
  return (
    <>
      {/* E-mail novo, formulário novo: o código e os avisos do anterior não valem mais. */}
      <EmailCodeForm key={user?.email} />
      <button
        type="button"
        onClick={() => {
          setEmail(user?.email ?? '');
          setEditing(true);
        }}
        className="mt-4 w-full text-center text-sm font-medium text-graphite-500 underline hover:text-graphite"
      >
        Digitei o e-mail errado
      </button>
    </>
  );
}
