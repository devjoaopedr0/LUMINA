import { useEffect, useState, type ReactNode } from "react";
import { AuthContext, type AuthContextValue, type SignupData } from './AuthContext';
import {
  apiAcceptTerms,
  apiLogin,
  apiLogout,
  apiLogoutAll,
  apiMe,
  apiRegister,
  apiResendVerification,
  apiSetPassword,
  apiVerifyEmail,
  apiUpdateProfile,
  onSessionExpired,
  refreshSession,
  type UpdateProfilePayload,
  type ApiUser,
} from "@/lib/api";
import { CURRENT_TERMS_VERSION } from "@/content/legal";
import { ACCESS_TOKEN_KEY, clearTokens, getAccessToken, getRefreshToken, setTokens } from "@/lib/auth";
import { isSessionRejected } from "@/lib/api-client-core";

/** Busca o usuário com até 3 tentativas (1 s e 3 s de espera) quando a falha é temporária. */
async function loadSession(token: string): Promise<ApiUser> {
  const waits = [1000, 3000];
  for (let i = 0; ; i++) {
    try {
      // Depois de uma renovação, o token guardado é o novo.
      return await apiMe(i === 0 ? token : getAccessToken() ?? token);
    } catch (error) {
      if (isSessionRejected(error) || i >= waits.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, waits[i]));
    }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const token = getAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setConnectionError(false);
    // Recarregar a página não pode tirar o aluno da conta: só a recusa do
    // servidor (sessão expirada ou encerrada) apaga os tokens. Falha de rede
    // ou servidor acordando ganha novas tentativas.
    loadSession(token)
      .then((me) => {
        if (!active) return;
        setUser(me);
        // Quem entrou antes do cookie ainda tem o refresh token no aparelho:
        // a API o troca por cookie HttpOnly e a cópia local é apagada.
        if (getRefreshToken()) void refreshSession();
      })
      .catch((error) => {
        if (!active) return;
        if (isSessionRejected(error)) clearTokens();
        else setConnectionError(true);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    function syncSession(event: StorageEvent) {
      if (event.storageArea !== localStorage || event.key !== ACCESS_TOKEN_KEY) return;
      if (!event.newValue) {
        setUser(null);
        return;
      }
      setLoading(true);
      apiMe(event.newValue)
        .then(setUser)
        .catch((error) => {
          if (!isSessionRejected(error)) return;
          clearTokens();
          setUser(null);
        })
        .finally(() => setLoading(false));
    }
    window.addEventListener("storage", syncSession);
    return () => window.removeEventListener("storage", syncSession);
  }, []);

  useEffect(() => {
    // Dispara quando um refresh de token falha de vez (refresh token também
    // expirado/inválido) — sem isso, `user` continuava preenchido mesmo com
    // a sessão morta, e o app seguia parecendo "logado" enquanto toda
    // chamada autenticada voltava um 401. Zerar `user` aqui já basta: o
    // ProtectedRoute redireciona pra /login sozinho.
    return onSessionExpired(() => setUser(null));
  }, []);

  async function login(email: string, password: string) {
    const res = await apiLogin({ email, password });
    setTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  }

  async function loginWithTokens(accessToken: string, refreshToken?: string | null) {
    const me = await apiMe(accessToken);
    setTokens(accessToken, refreshToken);
    setUser(me);
    return me;
  }

  async function signup(data: SignupData) {
    const res = await apiRegister(data);
    setTokens(res.accessToken, res.refreshToken);
    setUser(res.user);
    return res.user;
  }

  async function setPassword(password: string) {
    const token = getAccessToken();
    const updated = await apiSetPassword(token ?? "", password);
    setUser(updated);
    return updated;
  }

  async function verifyEmail(code: string) {
    const token = getAccessToken();
    const updated = await apiVerifyEmail(token ?? "", code);
    setUser(updated);
    return updated;
  }

  async function resendVerification() {
    const token = getAccessToken();
    await apiResendVerification(token ?? "");
  }

  async function updateProfile(data: UpdateProfilePayload) {
    const token = getAccessToken();
    const updated = await apiUpdateProfile(token ?? '', data);
    setUser(updated);
    return updated;
  }

  async function acceptTerms() {
    const token = getAccessToken();
    const updated = await apiAcceptTerms(token ?? '', CURRENT_TERMS_VERSION);
    setUser(updated);
    return updated;
  }

  function logout() {
    // Encerra a sessão no servidor e apaga o cookie; sair na tela não espera
    // a resposta (sem rede, o cookie vence sozinho no prazo).
    void apiLogout().catch(() => undefined);
    clearTokens();
    setUser(null);
  }

  async function logoutAll() {
    const token = getAccessToken();
    await apiLogoutAll(token ?? '');
    clearTokens();
    setUser(null);
  }

  const value: AuthContextValue = {
    user,
    loading,
    connectionError,
    retrySession: () => setAttempt((n) => n + 1),
    login,
    loginWithTokens,
    signup,
    setPassword,
    verifyEmail,
    resendVerification,
    updateProfile,
    replaceUser: setUser,
    acceptTerms,
    logout,
    logoutAll,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

