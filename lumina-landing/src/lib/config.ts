/** No domínio único, os botões usam caminhos do próprio site (`/login`, `/signup`). */
export const APP_URL = import.meta.env.VITE_APP_URL || (import.meta.env.VITE_SINGLE_DOMAIN === "true" ? "" : "http://localhost:5174");

/** Vazio até a caixa existir: assim o site não mostra um endereço que não recebe. */
export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || "";

/** Perfis oficiais. Sem endereço, o ícone não aparece. */
export const SOCIAL_LINKS = {
  instagram: import.meta.env.VITE_INSTAGRAM_URL || "",
  youtube: import.meta.env.VITE_YOUTUBE_URL || "",
  linkedin: import.meta.env.VITE_LINKEDIN_URL || "",
};
