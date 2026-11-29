/**
 * Layout único dos e-mails. Tabelas e estilo inline, porque Outlook e Gmail
 * ignoram boa parte do CSS. Todo texto dinâmico é escapado aqui; quem escreve
 * um e-mail novo só preenche `EmailContent`.
 *
 * Cores da marca (lumina-app/src/index.css). O logotipo é texto: os programas
 * de e-mail não mostram SVG, e ainda não há um PNG publicado.
 */

export interface EmailContent {
  subject: string;
  /** Trecho que aparece ao lado do assunto na caixa de entrada. */
  preheader: string;
  title: string;
  paragraphs: string[];
  /** Números reais (resumo semanal, dados da assinatura). */
  facts?: { label: string; value: string }[];
  list?: { title: string; items: string[] };
  /** Código de verificação em destaque. */
  code?: string;
  /** URL absoluta: use `appLink`. */
  cta?: { label: string; url: string };
  note?: string;
}

export interface EmailFooter {
  supportEmail: string;
  /** Só nos não essenciais. */
  unsubscribeUrl?: string;
  preferencesUrl?: string;
}

const COLOR = { graphite: '#1f2937', text: '#374151', muted: '#6b7280', line: '#e5e7eb', bg: '#f8fafc', primary: '#ffc107' };
const FONT = 'font-family:Arial,Helvetica,sans-serif;';

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

/** Uma linha só: quebra de linha no assunto permitiria injetar cabeçalhos. */
export function singleLine(value: string, max = 150): string {
  return value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim().slice(0, max);
}

/** Link para uma página do app. Só aceita caminho interno. */
export function appLink(appUrl: string, path: string, params: Record<string, string> = {}): string {
  if (!/^\/(?![/\\])/.test(path)) throw new Error('O link do e-mail precisa ser um caminho interno.');
  const base = new URL(appUrl);
  const url = new URL(path, base);
  if (url.origin !== base.origin || !['http:', 'https:'].includes(url.protocol)) throw new Error('Link de e-mail inválido.');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

/**
 * Nome para a saudação. O nome vem do cadastro, e alguém poderia escrever um
 * link nele para usar o nosso e-mail como spam: na dúvida, saudação sem nome.
 */
export function greeting(firstName: string | null | undefined): string {
  const name = singleLine(firstName ?? '', 60);
  return name && name.length <= 30 && /^[\p{L}\p{M}' -]+$/u.test(name) ? `Olá, ${name}!` : 'Olá!';
}

export function renderEmail(content: EmailContent, footer: EmailFooter): { subject: string; html: string; text: string } {
  const subject = singleLine(content.subject);
  const e = escapeHtml;
  const p = (text: string, style = '') => `<p style="margin:0 0 16px;${FONT}font-size:16px;line-height:1.6;color:${COLOR.text};${style}">${e(text)}</p>`;
  const row = (inner: string, padding = '0 32px') => `<tr><td style="padding:${padding};">${inner}</td></tr>`;

  const facts = content.facts?.length
    ? row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border:1px solid ${COLOR.line};">${content.facts
        .map((f) => `<tr><td style="padding:12px 16px;border-bottom:1px solid ${COLOR.line};${FONT}font-size:14px;color:${COLOR.muted};">${e(f.label)}</td><td align="right" style="padding:12px 16px;border-bottom:1px solid ${COLOR.line};${FONT}font-size:15px;font-weight:bold;color:${COLOR.graphite};">${e(f.value)}</td></tr>`)
        .join('')}</table>`)
    : '';
  const list = content.list?.items.length
    ? row(`${p(content.list.title, `font-weight:bold;margin-bottom:8px;color:${COLOR.graphite};`)}<ul style="margin:0 0 20px;padding:0 0 0 20px;">${content.list.items
        .map((item) => `<li style="${FONT}font-size:15px;line-height:1.7;color:${COLOR.text};">${e(item)}</li>`)
        .join('')}</ul>`)
    : '';
  const code = content.code
    ? row(`<p style="margin:8px 0 24px;padding:16px;background-color:${COLOR.bg};text-align:center;${FONT}font-size:32px;font-weight:bold;letter-spacing:8px;color:${COLOR.graphite};">${e(content.code)}</p>`)
    : '';
  const cta = content.cta
    ? row(`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td bgcolor="${COLOR.primary}" style="border-radius:24px;"><a href="${e(content.cta.url)}" style="display:inline-block;padding:14px 28px;${FONT}font-size:16px;font-weight:bold;color:${COLOR.graphite};text-decoration:none;">${e(content.cta.label)}</a></td></tr></table><p style="margin:0 0 20px;${FONT}font-size:12px;line-height:1.5;color:${COLOR.muted};word-break:break-all;">Se o botão não abrir, copie este endereço: ${e(content.cta.url)}</p>`)
    : '';
  const link = (url: string, label: string) => `<a href="${e(url)}" style="color:${COLOR.muted};text-decoration:underline;">${e(label)}</a>`;
  const links = [
    ...(footer.preferencesUrl ? [link(footer.preferencesUrl, 'Preferências de e-mail')] : []),
    ...(footer.unsubscribeUrl ? [link(footer.unsubscribeUrl, 'Descadastrar')] : []),
  ].join(' &nbsp;|&nbsp; ');

  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLOR.bg};">
<div style="display:none;max-height:0;overflow:hidden;">${e(singleLine(content.preheader))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${COLOR.bg}"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:600px;border:1px solid ${COLOR.line};">
<tr><td bgcolor="${COLOR.graphite}" style="padding:20px 32px;${FONT}font-size:20px;font-weight:bold;color:#ffffff;"><span style="color:${COLOR.primary};">&#9679;</span>&nbsp; Lumina</td></tr>
${row(`<h1 style="margin:0 0 20px;${FONT}font-size:24px;line-height:1.3;color:${COLOR.graphite};">${e(content.title)}</h1>${content.paragraphs.map((text) => p(text)).join('')}`, '32px 32px 0')}
${code}${facts}${list}${cta}
${content.note ? row(p(content.note, `font-size:13px;color:${COLOR.muted};`)) : ''}
<tr><td style="padding:20px 32px;border-top:1px solid ${COLOR.line};${FONT}font-size:12px;line-height:1.6;color:${COLOR.muted};">Lumina. Estude com direção.<br>Precisa de ajuda? ${link(`mailto:${footer.supportEmail}`, footer.supportEmail)}${links ? `<br>${links}` : ''}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;

  const text = [
    content.title,
    ...content.paragraphs,
    content.code ?? '',
    (content.facts ?? []).map((f) => `${f.label}: ${f.value}`).join('\n'),
    content.list?.items.length ? `${content.list.title}\n${content.list.items.map((item) => `- ${item}`).join('\n')}` : '',
    content.cta ? `${content.cta.label}: ${content.cta.url}` : '',
    content.note ?? '',
    [
      'Lumina. Estude com direção.',
      `Ajuda: ${footer.supportEmail}`,
      footer.preferencesUrl ? `Preferências de e-mail: ${footer.preferencesUrl}` : '',
      footer.unsubscribeUrl ? `Descadastrar: ${footer.unsubscribeUrl}` : '',
    ].filter(Boolean).join('\n'),
  ].filter(Boolean).join('\n\n');

  return { subject, html, text };
}
