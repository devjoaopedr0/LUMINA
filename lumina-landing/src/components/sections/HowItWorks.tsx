import { Reveal } from "@/components/ui/Reveal";

const STEPS = [
  { title: "Crie sua conta", text: "Nome, e-mail e senha, ou entre com o Google." },
  { title: "Monte seu cronograma", text: "Diga quando pode estudar e quais matérias entram." },
  { title: "Comece pelo próximo passo", text: "A Lumina mostra a primeira tarefa e acompanha sua evolução." },
];

export function HowItWorks() {
  return (
    <section id="como-funciona" className="scroll-mt-18 bg-white pb-20 md:pb-28">
      <div className="container-lumina">
        <Reveal>
          <h2 className="text-center text-4xl leading-[1.05] font-medium text-ink md:text-6xl">
            Três passos <span className="text-primary-700">e você está estudando.</span>
          </h2>
        </Reveal>
        <ol className="mt-12 grid gap-4 md:mt-16 md:grid-cols-3 md:gap-5">
          {STEPS.map((step, i) => (
            <li key={step.title}>
              <Reveal delay={i * 0.08} className="h-full rounded-[24px] bg-[#f2f2f0] p-7">
                <span className="slant flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-xl font-semibold text-ink">
                  <span className="skew-x-[14deg]">{i + 1}</span>
                </span>
                <h3 className="mt-6 text-2xl font-medium text-ink">{step.title}</h3>
                <p className="mt-2 text-base leading-relaxed text-graphite-500">{step.text}</p>
              </Reveal>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
