import { CalendarRange, Database, FileCheck2, Layers, ScanLine, Sparkles, type LucideIcon } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/utils";

export function Bento() {
  return (
    <section id="funcionalidades" className="relative scroll-mt-18 overflow-hidden bg-ink bg-[radial-gradient(circle_at_85%_0%,rgba(255,193,7,0.2),transparent_40%),radial-gradient(circle_at_0%_100%,rgba(255,193,7,0.12),transparent_40%)] py-20 md:py-28">
      <div aria-hidden className="slant absolute inset-y-0 right-[6%] w-16 bg-primary/10" />
      <div className="container-lumina relative">
        <Reveal>
          <h2 className="mx-auto max-w-3xl text-center text-4xl leading-[1.05] font-medium text-white md:text-6xl">
            Tudo que você precisa <span className="text-primary">para chegar lá.</span>
          </h2>
        </Reveal>
        <div className="mt-12 grid gap-4 md:mt-16 md:grid-cols-6">
          <Tile className="md:col-span-3" icon={Database} title="Banco de questões" text="Mais de 11 mil questões de provas anteriores, com filtro por matéria, assunto, ano e prova.">
            <div className="flex flex-wrap gap-2">
              {["Enem", "Fuvest", "Unicamp", "Unesp", "UERJ", "UECE", "ITA", "IME"].map((exam) => (
                <span key={exam} className="rounded-xl bg-white/10 px-3.5 py-1.5 text-base font-medium text-white">{exam}</span>
              ))}
            </div>
          </Tile>
          <Tile className="md:col-span-3" icon={FileCheck2} title="Redação corrigida pela IA" text="Digite ou fotografe a folha. Você recebe uma nota estimada e o que melhorar em cada competência.">
            <div className="flex items-end gap-2" aria-hidden>
              {[80, 80, 60, 80, 80].map((h, i) => (
                <div key={i} className="flex-1 text-center">
                  <div className="flex h-20 items-end overflow-hidden rounded-lg bg-white/10">
                    <div className="w-full bg-primary" style={{ height: `${h}%` }} />
                  </div>
                  <span className="mt-1.5 block text-xs font-semibold text-white/70">C{i + 1}</span>
                </div>
              ))}
            </div>
          </Tile>
          <Tile className="md:col-span-2" icon={CalendarRange} title="Cronograma" text="Você diz os dias e o tempo que tem. A Lumina monta o que estudar em cada um." />
          <Tile className="md:col-span-2" icon={Sparkles} title="LuminIA" text="Tira dúvidas de matéria, redação e questões. No modo socrático, faz você chegar à resposta." highlight />
          <Tile className="md:col-span-2" icon={Layers} title="Revisão no tempo certo" text="Seus erros vão para um caderno e voltam nos dias certos, junto com os flashcards." />
          <Tile className="md:col-span-6" icon={ScanLine} title="Simulados e cartão-resposta" text="Faça simulados no app ou responda no papel, fotografe o cartão e receba a correção." />
        </div>
      </div>
    </section>
  );
}

function Tile({ icon: Icon, title, text, children, className, highlight = false }: { icon: LucideIcon; title: string; text: string; children?: React.ReactNode; className?: string; highlight?: boolean }) {
  return (
    <Reveal className={className}>
      <article className={cn("flex h-full flex-col rounded-[24px] p-6 md:p-7", highlight ? "bg-primary text-ink" : "border border-white/10 bg-white/[0.06] text-white")}>
        <Icon className={cn("h-7 w-7", highlight ? "text-ink" : "text-primary")} />
        {children ? <div className="mt-6">{children}</div> : null}
        <h3 className="mt-6 text-2xl font-medium">{title}</h3>
        <p className={cn("mt-2 max-w-xl text-base leading-relaxed", highlight ? "text-ink/80" : "text-white/70")}>{text}</p>
      </article>
    </Reveal>
  );
}
