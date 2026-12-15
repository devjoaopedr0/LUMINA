/** Convite da comunidade no Discord. Só links https do Discord valem; o resto vira null (sem link). */
export function discordInvite(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase();
    return url.protocol === "https:" && ["discord.gg", "discord.com", "www.discord.com"].includes(host) ? url.href : null;
  } catch {
    return null;
  }
}
