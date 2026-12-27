import { ArrowRight, Check, FileCheck2, MessageCircle, TrendingUp, type LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { buttonVariants } from "@/components/ui/Button";
import { Kicker } from "@/components/ui/Kicker";
import { Phone } from "@/components/ui/Phone";
import { cn } from "@/lib/utils";
import { APP_URL } from "@/lib/config";

const STEPS = ["1. Sua conta", "2. Seu cronograma", "3. Estudar"];
const INCLUDED = ["Cronograma no seu ritmo", "Questões de provas anteriores", "2 correções de redação por mês", "10 mensagens por dia com a LuminIA"];

export function Hero() {
  return (
    <section id="top" className="relative overflow-hidden bg-white pt-28 pb-16 lg:min-h-[860px] lg:pt-32 lg:pb-24">
      {/* Painel escuro inclinado, com a faixa amarela na borda. */}
      <div aria-hidden className="absolute inset-y-0 left-[66%] hidden w-[70%] lg:block">
        <div className="slant absolute inset-y-0 -left-14 w-5 origin-top bg-primary" />
        <div className="slant absolute inset-0 origin-top bg-ink bg-[radial-gradient(circle_at_40%_35%,rgba(255,193,7,0.22),transparent_55%)]" />
      </div>

      <div className="container-lumina relative grid items-center gap-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-10">
        <div>
          <Kicker>Plataforma Lumina</Kicker>
          <h1 className="mt-5 text-[clamp(2rem,9.6vw,3.6rem)] leading-[1.04] font-medium text-ink lg:text-[3.1rem] xl:text-[3.5rem]">
            Sua aprovação inteira <span className="block text-primary-700">em um só lugar.</span>
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-graphite-500 md:text-xl">
            Cronograma, questões, redação, simulados e uma IA que tira dúvidas. Tudo pensado para o Enem e os vestibulares.
          </p>

          <div className="mt-8 max-w-lg rounded-[28px] border border-surface-line bg-white p-6 shadow-[0_24px_60px_-24px_rgba(13,19,29,0.25)] sm:p-7">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-2xl font-medium text-ink">Comece agora</h2>
              <p className="text-xl font-semibold text-primary-700">Grátis</p>
            </div>
            <ol className="mt-4 grid grid-cols-3 gap-2">
              {STEPS.map((step, i) => (
                <li key={step} className={cn("text-xs font-semibold sm:text-[13px]", i === 0 ? "text-primary-800" : "text-graphite-500")}>
                  <span aria-hidden className={cn("slant mb-2.5 block h-1.5", i === 0 ? "bg-primary" : "bg-surface-line")} />
                  {step}
                </li>
              ))}
            </ol>
            <ul className="mt-6 grid gap-2.5 sm:grid-cols-2">
              {INCLUDED.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[15px] leading-snug text-graphite-700">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary-700" strokeWidth={3} />
                  {item}
                </li>
              ))}
            </ul>
            <a href={`${APP_URL}/signup`} className={buttonVariants({ size: "lg", className: "mt-6 w-full" })}>
              Criar conta grátis
              <ArrowRight className="h-5 w-5" />
            </a>
            <p className="mt-4 text-center text-sm text-graphite-500">
              Sem cartão. Prefere tudo liberado?{" "}
              <a href={`${APP_URL}/teste-gratis`} className="font-semibold text-ink underline underline-offset-4">
                Peça 1 mês de Premium
              </a>
            </p>
          </div>
        </div>

        <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} className="relative mx-auto w-full max-w-[600px]">
          <div aria-hidden className="absolute -inset-x-[30vw] top-[18%] bottom-[-64px] bg-ink bg-[radial-gradient(circle_at_50%_20%,rgba(255,193,7,0.25),transparent_60%)] [clip-path:polygon(0_14%,100%_0,100%_100%,0_100%)] lg:hidden" />
          <div className="relative flex items-center justify-center pt-8">
            <Phone screen="redacao" eager className="w-[38%] translate-x-[22%] translate-y-6 -rotate-[7deg]" />
            <Phone screen="painel" eager className="relative z-10 w-[47%] shrink-0" />
            <Phone screen="chat" eager className="w-[38%] -translate-x-[22%] translate-y-6 rotate-[7deg]" />
          </div>
          <Chip icon={TrendingUp} className="top-0 left-[4%] sm:left-[14%]">Seu próximo passo, todo dia</Chip>
          <Chip icon={MessageCircle} className="right-0 bottom-[30%] lg:-right-4">Dúvida? A LuminIA explica</Chip>
          <Chip icon={FileCheck2} className="bottom-[4%] left-0">Redação por competência</Chip>
        </motion.div>
      </div>
    </section>
  );
}

function Chip({ icon: Icon, children, className }: { icon: LucideIcon; children: string; className?: string }) {
  return (
    <div className={cn("absolute z-20 flex items-center gap-2.5 rounded-2xl bg-white p-2 pr-4 text-[13px] font-semibold text-ink shadow-[0_18px_40px_-12px_rgba(13,19,29,0.4)] sm:gap-3 sm:p-2.5 sm:pr-5 sm:text-base", className)}>
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary sm:h-10 sm:w-10">
        <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
      </span>
      {children}
    </div>
  );
}
