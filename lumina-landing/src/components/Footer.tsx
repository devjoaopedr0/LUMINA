import { Mail } from "lucide-react";
import type { ComponentType } from "react";
import { Logo } from "@/components/Logo";
import { APP_URL, CONTACT_EMAIL, DISCORD_URL, SOCIAL_LINKS } from "@/lib/config";
import { InstagramIcon, YoutubeIcon, LinkedinIcon } from "@/components/SocialIcons";

type FooterLink = { label: string; href: string };

// Só destinos que existem: seções desta página e páginas da plataforma.
const COLUMNS: Array<{ title: string; links: FooterLink[] }> = [
  {
    title: "Produto",
    links: [
      { label: "Recursos", href: "#funcionalidades" },
      { label: "Por dentro do app", href: "#por-dentro" },
      { label: "Como funciona", href: "#como-funciona" },
      { label: "Premium", href: "#premium" },
    ],
  },
  {
    title: "Suporte",
    links: [
      { label: "Perguntas frequentes", href: "#faq" },
      ...(DISCORD_URL ? [{ label: "Comunidade no Discord", href: DISCORD_URL }] : []),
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
    <footer className="border-t border-white/10 bg-ink pt-14">
      <div className="container-lumina">
        <div className="grid grid-cols-2 gap-10 pb-12 md:grid-cols-5">
          <div className="col-span-2">
            <Logo dark />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-white/70">
              Cronograma, questões, redação e IA para o Enem e os vestibulares.
            </p>
            {SOCIAL.length > 0 && (
              <div className="mt-5 flex items-center gap-3">
                {SOCIAL.map(({ label, href, Icon }) => (
                  <a
                    key={label}
                    href={href}
                    aria-label={label}
                    {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 text-white/70 transition-colors hover:border-white/50 hover:text-white"
                  >
                    <Icon className="h-4 w-4" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {COLUMNS.map((col) => (
            <div key={col.title}>
              <h4 className="text-sm font-semibold text-white">{col.title}</h4>
              <ul className="mt-4 flex flex-col gap-3">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      {...(link.href === DISCORD_URL ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      className="text-sm text-white/70 transition-colors hover:text-white"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-col items-center justify-between gap-4 border-t border-white/10 py-6 text-xs text-white/60 md:flex-row">
          <p>© {new Date().getFullYear()} Lumina. Todos os direitos reservados.</p>
          <p>Feito para quem quer estudar com direção.</p>
        </div>
      </div>
    </footer>
  );
}
