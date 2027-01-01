/** No domínio único, os botões usam caminhos do próprio site (`/login`, `/signup`). */
export const APP_URL = import.meta.env.VITE_APP_URL || (import.meta.env.VITE_SINGLE_DOMAIN === "true" ? "" : "http://localhost:5174");

/** E-mail de apoio. VITE_CONTACT_EMAIL troca o endereço no build. */
export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || "luminaeduapp.startup@gmail.com";

/** Convite da comunidade no Discord (padrão em scripts/build-web.mjs). Vazio, a chamada não aparece. */
export const DISCORD_URL = import.meta.env.VITE_DISCORD_INVITE_URL || "";

/** Perfis oficiais. Sem endereço, o ícone não aparece. */
export const SOCIAL_LINKS = {
  instagram: import.meta.env.VITE_INSTAGRAM_URL || "",
  youtube: import.meta.env.VITE_YOUTUBE_URL || "",
  linkedin: import.meta.env.VITE_LINKEDIN_URL || "",
};
