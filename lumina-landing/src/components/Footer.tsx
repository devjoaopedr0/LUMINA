import { Mail } from "lucide-react";
import type { ComponentType } from "react";
import { Logo } from "@/components/Logo";
import { APP_URL, CONTACT_EMAIL, SOCIAL_LINKS } from "@/lib/config";
import { InstagramIcon, YoutubeIcon, LinkedinIcon } from "@/components/SocialIcons";

type FooterLink = { label: string; href: string };

// Só destinos que existem: seções desta página e páginas da plataforma.
const COLUMNS: Array<{ title: string; links: FooterLink[] }> = [
  {
    title: "Produto",
    links: [
      { label: "Solução", href: "#solucao" },
      { label: "Como funciona", href: "#como-funciona" },
      { label: "Funcionalidades", href: "#funcionalidades" },
      { label: "LuminIA", href: "#luminia" },
    ],
  },
  {
    title: "Suporte",
    links: [
      { label: "Perguntas frequentes", href: "#faq" },
      // Sem a caixa de e-mail configurada, o link não aparece.
      ...(CONTACT_EMAIL ? [{ label: "Contato", href: `mailto:${CONTACT_EMAIL}` }] : []),
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Termos de uso", href: `${APP_URL}/termos` },
      { label: "Privacidade", href: `${APP_URL}/privacidade` },
    ],
  },
];

const SOCIAL: Array<{ label: string; href: string; Icon: ComponentType<{ className?: string }> }> = [
  { label: "Instagram da Lumina", href: SOCIAL_LINKS.instagram, Icon: InstagramIcon },
  { label: "YouTube da Lumina", href: SOCIAL_LINKS.youtube, Icon: YoutubeIcon },
  { label: "LinkedIn da Lumina", href: SOCIAL_LINKS.linkedin, Icon: LinkedinIcon },
  { label: "E-mail da Lumina", href: CONTACT_EMAIL ? `mailto:${CONTACT_EMAIL}` : "", Icon: Mail },
].filter((item) => item.href);

export function Footer() {
  return (
    <footer className="border-t border-surface-line bg-white pt-16">
      <div className="container-lumina">
        <div className="grid grid-cols-2 gap-10 pb-12 md:grid-cols-5">
          <div className="col-span-2">
            <Logo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-graphite-500">
              A plataforma inteligente que acompanha toda a jornada de aprendizagem.
            </p>
            {SOCIAL.length > 0 && (
              <div className="mt-5 flex items-center gap-3">
                {SOCIAL.map(({ label, href, Icon }) => (
                  <a
                    key={label}
                    href={href}
                    aria-label={label}
                    {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-surface-line text-graphite-500 transition-colors hover:border-graphite/30 hover:text-graphite"
                  >
                    <Icon className="h-4 w-4" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h4 className="text-sm font-semibold text-graphite">{col.title}</h4>
              <ul className="mt-4 flex flex-col gap-3">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a href={link.href} className="text-sm text-graphite-500 transition-colors hover:text-graphite">
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-col items-center justify-between gap-4 border-t border-surface-line py-6 text-xs text-graphite-400 md:flex-row">
          <p>© {new Date().getFullYear()} Lumina. Todos os direitos reservados.</p>
          <p>Feito para quem quer estudar com direção.</p>
        </div>
      </div>
    </footer>
  );
}
