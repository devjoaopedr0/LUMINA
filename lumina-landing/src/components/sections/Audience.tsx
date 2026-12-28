import { Building2, Check, GraduationCap, Presentation } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";

const AUDIENCES: { icon: typeof Check; title: string; note?: string; items: string[] }[] = [
  { icon: GraduationCap, title: "Para quem estuda", items: ["Cronograma e próximo passo do dia", "Questões, simulados e redação", "LuminIA para tirar dúvidas"] },
  { icon: Presentation, title: "Para quem ensina", note: "Novas inscrições fechadas por enquanto", items: ["Gestão de turmas sem custo", "Cartão-resposta corrigido por foto", "Desempenho por turma e por aluno"] },
  { icon: Building2, title: "Para escolas e cursinhos", items: ["Uma licença para todos os alunos", "Premium estendido à base", "Acompanhamento da coordenação"] },
];

export function Audience() {
  return (
    <section id="publico" className="scroll-mt-18 bg-white pt-20 md:pt-28">
      <div className="container-lumina">
        <Reveal>
          <h2 className="mx-auto max-w-3xl text-center text-4xl leading-[1.05] font-medium text-ink md:text-6xl">
            Quem estuda, quem ensina, <span className="text-primary-700">quem coordena.</span>
          </h2>
        </Reveal>
        <div className="mt-12 grid gap-10 md:mt-16 md:grid-cols-3 md:gap-0 md:divide-x md:divide-surface-line">
          {AUDIENCES.map((a) => (
            <Reveal key={a.title} className="md:px-8 md:first:pl-0 md:last:pr-0">
              <a.icon className="h-8 w-8 text-primary-700" />
              <h3 className="mt-5 text-2xl font-medium text-ink">{a.title}</h3>
              {a.note ? <p className="mt-2 text-sm font-semibold text-primary-700">{a.note}</p> : null}
              <ul className="mt-4 grid gap-3">
                {a.items.map((item) => (
                  <li key={item} className="flex gap-2.5 text-base text-graphite-700">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-primary-700" strokeWidth={3} />
                    {item}
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
