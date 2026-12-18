import { socketAddress } from "@/lib/socket-address";
import { discordInvite } from "@/lib/discord";

/** Site, plataforma e API no mesmo domínio (definido por scripts/build-web.mjs). */
const SINGLE_DOMAIN = import.meta.env.VITE_SINGLE_DOMAIN === "true";

export const LANDING_URL = import.meta.env.VITE_LANDING_URL || (SINGLE_DOMAIN ? "/" : "http://localhost:5173");
export const API_URL = import.meta.env.VITE_API_URL || (SINGLE_DOMAIN ? "/api" : "http://localhost:3001");

/** Convite da comunidade no Discord (VITE_DISCORD_INVITE_URL); null = sem link. */
export const DISCORD_URL = discordInvite(import.meta.env.VITE_DISCORD_INVITE_URL);

/**
 * API rodando como função (Vercel): as salas usam consultas periódicas em vez
 * de socket, e arquivos grandes vão em partes. Com a API num servidor sempre
 * ligado, desligue (VITE_API_SERVERLESS=false no build).
 */
export const API_SERVERLESS = import.meta.env.VITE_API_SERVERLESS === "true";

/** Endereço e caminho do tempo real para um grupo de salas (`/groups` ou `/classes`). */
export const socketFor = (namespace: string) => socketAddress(API_URL, namespace, window.location.origin);
