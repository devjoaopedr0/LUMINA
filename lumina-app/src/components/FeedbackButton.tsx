import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { CheckCircle2, LoaderCircle, MessageSquarePlus, MessagesSquare, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, apiSendFeedback } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';
import { FEEDBACK_KIND_LABEL, trackEvent, type FeedbackKind } from '@/lib/beta';
import { DISCORD_URL } from '@/lib/config';

const KINDS = Object.keys(FEEDBACK_KIND_LABEL) as FeedbackKind[];

/**
 * Botão "Feedback" em todas as telas do app: a pessoa conta o que deu errado
 * ou sugere algo, e a tela em que ela estava vai junto (só o caminho).
 */
export function FeedbackButton() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>('BUG');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) textRef.current?.focus();
  }, [open, kind]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!user?.termsCurrent || !pathname.startsWith('/app')) return null;

  function openPanel() {
    setOpen(true);
    setSent(false);
    setError('');
    trackEvent('feedback_opened', { page: pathname });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (message.trim().length < 3 || sending) return;
    setSending(true);
    setError('');
    try {
      await apiSendFeedback(getAccessToken() ?? '', { kind, message: message.trim(), page: pathname });
      setSent(true);
      setMessage('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Não foi possível enviar agora. Tente de novo.');
    } finally {
      setSending(false);
    }
  }

  // O painel (/app) tem o menu lateral fixo de 280px em telas largas: ali o botão
  // fica ao lado dele. No celular, z-25 deixa o botão atrás do menu aberto (z-40).
  const besideMenu = /^\/app\/?$/.test(pathname) ? 'lg:left-[304px]' : '';
  // Aberto no celular, o formulário ocupa a largura toda: sobe para não ficar sob a LuminIA.
  const bottom = open ? 'bottom-24' : 'bottom-5';

  return (
    <div className={`fixed left-5 z-25 sm:bottom-6 sm:left-6 print:hidden ${bottom} ${besideMenu}`}>
      {open ? (
        <section role="dialog" aria-label="Enviar feedback" className="w-[min(360px,calc(100vw-40px))] rounded-2xl border border-surface-line bg-white p-4 shadow-2xl shadow-graphite/20">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Enviar feedback</h2>
              <p className="mt-0.5 text-xs text-graphite-500">Vai direto para o e-mail da equipe da Lumina, com a tela em que você está.</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="rounded-lg p-1 text-graphite-500 hover:bg-surface-card hover:text-graphite"><X className="h-4 w-4" /></button>
          </div>

          {sent ? (
            <div role="status" className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Recebido, obrigado! Isso ajuda a melhorar a Lumina.</span>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-3 space-y-3">
              <div role="radiogroup" aria-label="Tipo" className="flex flex-wrap gap-1.5">
                {KINDS.map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`rounded-full px-3 py-1 text-xs font-semibold ${kind === k ? 'bg-graphite text-white' : 'bg-surface-card text-graphite-600 hover:bg-surface-line'}`}>
                    {FEEDBACK_KIND_LABEL[k]}
                  </button>
                ))}
              </div>
              <label className="block">
                <span className="sr-only">Mensagem</span>
                <textarea
                  ref={textRef}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  maxLength={2000}
                  rows={4}
                  placeholder={kind === 'BUG' ? 'O que você tentou fazer e o que aconteceu?' : 'Conte para a gente…'}
                  className="w-full resize-none rounded-xl border border-surface-line bg-surface-card p-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </label>
              <p className="text-[11px] text-graphite-400">Não escreva senhas nem dados pessoais de outras pessoas.</p>
              {error ? <p role="alert" className="text-sm text-red-700">{error}</p> : null}
              <button type="submit" disabled={message.trim().length < 3 || sending} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-graphite transition hover:bg-primary-400 disabled:cursor-not-allowed disabled:opacity-40">
                {sending ? <LoaderCircle className="h-4 w-4 animate-spin" /> : null}
                Enviar
              </button>
            </form>
          )}
          {DISCORD_URL ? (
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="mt-3 flex items-center gap-2 border-t border-surface-line pt-3 text-xs font-semibold text-graphite-600 hover:text-graphite">
              <MessagesSquare className="h-4 w-4 text-primary-600" />Ou fale com a gente e com outros alunos no Discord
            </a>
          ) : null}
        </section>
      ) : (
        <button type="button" onClick={openPanel} aria-label="Enviar feedback" className="flex items-center gap-2 rounded-full border border-surface-line bg-white p-2.5 text-sm font-semibold text-graphite-600 shadow-lg shadow-graphite/10 transition hover:text-graphite sm:px-3.5 sm:py-2">
          <MessageSquarePlus className="h-4 w-4" />
          <span className="hidden sm:inline">Feedback</span>
        </button>
      )}
    </div>
  );
}
