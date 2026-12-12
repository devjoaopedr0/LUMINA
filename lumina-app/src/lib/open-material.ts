import { apiMaterialFileUrl } from '@/lib/api';
import { getAccessToken } from '@/lib/auth';

/** Abre um material da central: o link direto, ou o arquivo (PDF) numa aba nova. */
export async function openMaterial(m: { id: string; url?: string | null; hasFile?: boolean }, page?: number) {
  if (m.url && !m.hasFile) {
    window.open(m.url, '_blank', 'noopener,noreferrer');
    return;
  }
  // Abre a aba antes do download para o navegador não bloquear o pop-up.
  const tab = window.open('', '_blank');
  try {
    const url = await apiMaterialFileUrl(getAccessToken() ?? '', m.id);
    if (tab) tab.location.href = page ? `${url}#page=${page}` : url;
  } catch {
    tab?.close();
    alert('Não foi possível abrir o arquivo do material.');
  }
}
