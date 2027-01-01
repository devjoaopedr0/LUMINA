import { MessagesSquare } from "lucide-react";
import { buttonVariants } from "@/components/ui/Button";
import { Kicker } from "@/components/ui/Kicker";
import { Reveal } from "@/components/ui/Reveal";
import { DISCORD_URL } from "@/lib/config";

export function Community() {
  if (!DISCORD_URL) return null;
  return (
    <section id="comunidade" className="border-t border-surface-line bg-white py-16 md:py-20">
      <div className="container-lumina">
        <Reveal className="flex flex-col items-start gap-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <Kicker>Comunidade</Kicker>
            <h2 className="mt-5 text-3xl leading-tight font-medium text-ink lg:text-5xl">Venha fazer parte da nossa comunidade no Discord.</h2>
            <p className="mt-4 text-lg text-graphite-600">Tire dúvidas, estude com companhia e participe do desafio da semana.</p>
          </div>
          <div className="shrink-0">
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className={buttonVariants({ size: "lg" })}>
              <MessagesSquare className="h-5 w-5" />
              Entrar na comunidade
            </a>
            <p className="mt-3 max-w-64 text-sm text-graphite-600">A partir de 13 anos. Menores de 18 precisam da autorização do responsável.</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
