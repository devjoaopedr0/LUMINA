import { ArrowRight } from "lucide-react";
import { motion, useScroll } from "framer-motion";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { buttonVariants } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { APP_URL } from "@/lib/config";

const LINKS = [
  { label: "Recursos", href: "#funcionalidades" },
  { label: "Por dentro do app", href: "#por-dentro" },
  { label: "Dúvidas", href: "#faq" },
];

export function Navbar() {
  const { scrollYProgress } = useScroll();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 transition-colors duration-300", scrolled && "border-b border-surface-line bg-white/90 backdrop-blur-md")}>
      <motion.div aria-hidden style={{ scaleX: scrollYProgress }} className="absolute inset-x-0 top-0 h-[3px] origin-left bg-primary" />
      <nav className="container-lumina flex h-18 items-center justify-between gap-4" aria-label="Principal">
        <a href="#top" aria-label="Lumina, início da página">
          <Logo />
        </a>
        <div className="hidden items-center gap-7 md:flex lg:mr-auto lg:ml-10">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className="text-[15px] font-medium text-graphite-700 hover:text-ink">
              {link.label}
            </a>
          ))}
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          <a
            href={`${APP_URL}/login`}
            className={cn("rounded-xl px-3 py-2.5 text-[15px] font-semibold text-ink", !scrolled && "lg:text-white")}
          >
            Entrar
          </a>
          <a href={`${APP_URL}/signup`} className={buttonVariants({ size: "sm" })}>
            <span>Começar<span className="hidden sm:inline"> agora</span></span>
            <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </nav>
    </header>
  );
}
