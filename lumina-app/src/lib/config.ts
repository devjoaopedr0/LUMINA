import { socketAddress } from "@/lib/socket-address";

/** Site, plataforma e API no mesmo domínio (definido por scripts/build-web.mjs). */
const SINGLE_DOMAIN = import.meta.env.VITE_SINGLE_DOMAIN === "true";

export const LANDING_URL = import.meta.env.VITE_LANDING_URL || (SINGLE_DOMAIN ? "/" : "http://localhost:5173");
export const API_URL = import.meta.env.VITE_API_URL || (SINGLE_DOMAIN ? "/api" : "http://localhost:3001");

/** Endereço e caminho do tempo real para um grupo de salas (`/groups` ou `/classes`). */
export const socketFor = (namespace: string) => socketAddress(API_URL, namespace, window.location.origin);
