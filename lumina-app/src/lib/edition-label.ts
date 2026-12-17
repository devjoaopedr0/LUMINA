/** "FUVEST 2027": nome da edição com o ano, sem repetir quando o nome já traz o ano. */
export function editionLabel(edition: { name: string; year: number | null } | null | undefined): string {
  if (!edition) return '';
  const name = edition.name.trim();
  if (!edition.year || new RegExp(`\\b${edition.year}\\b`).test(name)) return name;
  return `${name} ${edition.year}`;
}
