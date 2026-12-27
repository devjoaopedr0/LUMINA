import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "framer-motion";
import { useRef, useState } from "react";
import { PhoneFrame, ScreenImage, type Screen } from "@/components/ui/Phone";
import { cn } from "@/lib/utils";

const STOPS: { screen: Screen; tag: string; title: string; text: string }[] = [
  { screen: "cronograma", tag: "Cronograma", title: "Um plano que cabe na sua semana", text: "Escolha os dias, o tempo e a data da prova. O cronograma se monta em três passos." },
  { screen: "painel", tag: "Seu dia", title: "Abra o app e saiba o que fazer", text: "O próximo passo aparece primeiro, com o motivo. As tarefas do dia e a sua sequência vêm logo abaixo." },
  { screen: "questao", tag: "Questões", title: "Respondeu? Entenda na hora", text: "Cada resposta mostra o resultado e, quando há, o gabarito comentado. O que você erra vai para o caderno de erros." },
  { screen: "redacao", tag: "Redação", title: "Veja onde ganhar pontos", text: "Nota estimada, faixa provável e comentários em cada uma das cinco competências do Enem." },
  { screen: "chat", tag: "LuminIA", title: "Uma mentora para a sua dúvida", text: "Pergunte ou mande a foto de uma questão. Se preferir, ela guia você até a resposta com perguntas." },
];

/** O celular fica parado e troca de tela conforme a rolagem. */
export function AppTour() {
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (v) => setActive(Math.min(STOPS.length - 1, Math.max(0, Math.floor(v * STOPS.length)))));
  const stop = STOPS[active];

  function goTo(i: number) {
    const el = ref.current;
    if (!el) return;
    const range = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + (range * (i + 0.5)) / STOPS.length, behavior: "smooth" });
  }

  return (
    <section id="por-dentro" ref={ref} aria-label="Por dentro do app" className="relative bg-[#f2f2f0]" style={{ height: `${STOPS.length * 80 + 20}vh` }}>
      <div className="sticky top-0 flex h-svh flex-col overflow-hidden pt-24 pb-5">
        <div className="container-lumina relative grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] items-center gap-4 lg:grid-cols-[1fr_auto_1fr] lg:grid-rows-1 lg:gap-12">
          <div aria-hidden className="absolute top-1/2 left-1/2 hidden aspect-square h-[88%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_30px_80px_-30px_rgba(13,19,29,0.2)] lg:block" />

          <div className="relative z-10 min-h-[172px] text-center lg:min-h-0 lg:text-left">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={stop.screen} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -18 }} transition={{ duration: 0.22 }}>
                <p className="text-sm font-semibold tracking-[0.06em] text-primary-800 uppercase">
                  0{active + 1} · {stop.tag}
                </p>
                <h2 className="mx-auto mt-2 max-w-md text-3xl leading-[1.08] font-medium text-ink md:text-4xl lg:mx-0 lg:mt-3 lg:text-5xl">{stop.title}</h2>
                <p className="mx-auto mt-3 max-w-md text-base leading-relaxed text-graphite-500 lg:mx-0 lg:max-w-[300px] lg:text-lg">{stop.text}</p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="relative z-10 mx-auto flex h-full min-h-0 items-center">
            <PhoneFrame className="aspect-[1000/2108] h-full max-h-[700px]">
              {STOPS.map((s, i) => (
                <motion.div key={s.screen} aria-hidden={i !== active} className="absolute inset-0" initial={false} animate={{ y: i === active ? "0%" : i < active ? "-100%" : "100%" }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
                  <ScreenImage screen={s.screen} />
                </motion.div>
              ))}
            </PhoneFrame>
          </div>

          <div className="absolute top-1/2 right-6 z-10 flex -translate-y-1/2 items-center lg:relative lg:top-auto lg:right-auto lg:translate-y-0 lg:justify-end lg:gap-8">
            <span aria-hidden className="outline-number hidden font-display text-[11rem] leading-none font-semibold tracking-tighter xl:block">0{active + 1}</span>
            <div className="flex flex-col">
              {STOPS.map((s, i) => (
                <button key={s.screen} type="button" onClick={() => goTo(i)} aria-label={`Ver ${s.tag}`} aria-current={i === active ? "step" : undefined} className="flex h-11 w-6 items-center justify-center">
                  <span className={cn("h-9 w-1 transition-colors", i === active ? "bg-primary" : "bg-graphite/15")} />
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="mt-3 text-center text-xs text-graphite-500">Telas do app com dados de exemplo.</p>
      </div>
    </section>
  );
}
