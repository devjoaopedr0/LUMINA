import { ArrowRight, Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/Button";
import { Reveal } from "@/components/ui/Reveal";
import { APP_URL } from "@/lib/config";

const PREMIUM = ["8 correções de redação por mês", "Simulados ilimitados", "100 mensagens por dia com a LuminIA", "Flashcards gerados por IA"];

export function Offer() {
  return (
    <section id="premium" className="scroll-mt-18 bg-white py-20 md:py-28">
      <div className="container-lumina">
        <Reveal>
          <div className="relative overflow-hidden rounded-[32px] bg-primary px-7 py-10 md:px-14 md:py-16">
            <div aria-hidden className="slant absolute inset-y-0 right-[-8%] hidden w-[50%] bg-ink md:block" />
            <div aria-hidden className="slant absolute inset-y-0 right-[44%] hidden w-3 bg-white md:block" />
            <div className="relative grid gap-10 md:grid-cols-[1.25fr_1fr] md:items-center md:gap-24">
              <div className="md:pr-6">
                <h2 className="text-4xl leading-[1.04] font-medium text-ink lg:text-[3.4rem]">Tudo o que você precisa, em um só plano.</h2>
                <p className="mt-4 max-w-md text-lg leading-relaxed text-ink/80">Premium para alunos: no plano anual, em 12 cobranças mensais no cartão, ou no mensal, que você cancela quando quiser.</p>
                <a href={`${APP_URL}/signup`} className={buttonVariants({ variant: "secondary", size: "lg", className: "mt-7 bg-ink" })}>
                  Criar minha conta
                  <ArrowRight className="h-5 w-5" />
                </a>
              </div>
              <ul className="grid gap-4 rounded-2xl bg-ink p-6 text-white md:bg-transparent md:p-0 md:pl-8">
                {PREMIUM.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-lg">
                    <Check className="mt-1 h-5 w-5 shrink-0 text-primary" strokeWidth={3} />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
