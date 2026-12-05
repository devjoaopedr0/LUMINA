import { useState, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { API_URL } from "@/lib/config";
import { cn } from "@/lib/utils";

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.9c1.7-1.57 2.7-3.88 2.7-6.62z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26c-.8.54-1.83.86-3.06.86-2.35 0-4.34-1.59-5.05-3.72H.95v2.33A9 9 0 0 0 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.95 10.7A5.4 5.4 0 0 1 3.67 9c0-.59.1-1.17.28-1.7V4.97H.95A9 9 0 0 0 0 9c0 1.45.35 2.83.95 4.03z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .95 4.97L3.95 7.3C4.66 5.17 6.65 3.58 9 3.58z"
      />
    </svg>
  );
}

export function GoogleButton({
  className,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={cn(
        "flex h-12 w-full items-center justify-center gap-3 rounded-full border border-surface-line bg-white text-sm font-semibold text-graphite transition-all duration-300 hover:-translate-y-0.5 hover:border-graphite/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0",
        className
      )}
      {...props}
    >
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          Redirecionando para o Google...
        </>
      ) : (
        <>
          <GoogleLogo />
          {children ?? "Continuar com Google"}
        </>
      )}
    </button>
  );
}

/** Botão "Continuar com Google" + divisória, usado no login e no cadastro. */
export function GoogleSignIn({ label }: { label?: string }) {
  const [redirecting, setRedirecting] = useState(false);
  return (
    <>
      <GoogleButton
        loading={redirecting}
        onClick={() => {
          setRedirecting(true);
          window.location.href = `${API_URL}/auth/google`;
        }}
      >
        {label}
      </GoogleButton>
      <div className="my-6 flex items-center gap-3">
        <div className="h-px flex-1 bg-surface-line" />
        <span className="text-xs text-graphite-400">ou continue com e-mail</span>
        <div className="h-px flex-1 bg-surface-line" />
      </div>
    </>
  );
}
