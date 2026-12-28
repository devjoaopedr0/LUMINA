import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/Button";
import { Kicker } from "@/components/ui/Kicker";
import { Reveal } from "@/components/ui/Reveal";
import { APP_URL, CONTACT_EMAIL } from "@/lib/config";

export function FinalCta() {
  return (
    <section className="relative overflow-hidden bg-ink py-20 md:py-28">
      <div aria-hidden className="slant absolute inset-y-0 right-[24%] hidden w-[17%] bg-primary md:block" />
      <div aria-hidden className="slant absolute inset-y-0 right-[-10%] hidden w-[24%] bg-primary md:block" />
      <div className="container-lumina relative">
        <Reveal className="md:max-w-[52%]">
          <Kicker light>Estude com direção</Kicker>
          <h2 className="mt-5 text-4xl leading-[1.05] font-medium text-white lg:text-6xl">Seu próximo passo começa hoje.</h2>
          <p className="mt-4 text-lg text-white/70">Crie sua conta, escolha o plano e monte seu cronograma.</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a href={`${APP_URL}/signup`} className={buttonVariants({ size: "lg" })}>
              Criar minha conta
              <ArrowRight className="h-5 w-5" />
            </a>
            {CONTACT_EMAIL ? (
              <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-white underline underline-offset-4">
                Falar com a equipe
              </a>
            ) : null}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
