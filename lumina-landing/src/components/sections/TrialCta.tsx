import { ArrowRight, CheckCircle2, ClipboardList, KeyRound, MailCheck } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { buttonVariants } from "@/components/ui/Button";
import { APP_URL } from "@/lib/config";

const STEPS = [
  {
    icon: ClipboardList,
    title: "Faça sua inscrição",
    description: "Nome, e-mail e se você é aluno ou professor. Leva menos de um minuto.",
  },
  {
    icon: MailCheck,
    title: "Receba a liberação",
    description: "Nossa equipe confere o pedido e envia seu acesso por e-mail.",
  },
  {
    icon: KeyRound,
    title: "Crie sua senha e comece",
    description: "Um mês com a Lumina completa para estudar ou acompanhar suas turmas.",
  },
];

const INCLUDED = [
  "Todos os recursos do plano Premium por 1 mês",
  "Sem cartão de crédito e sem cobrança no fim do teste",
  "Para alunos e professores",
];

export function TrialCta() {
  return (
    <section id="teste-gratis" className="py-24 md:py-32">
      <div className="container-lumina">
        <Reveal>
          <div className="grid grid-cols-1 items-center gap-12 rounded-[32px] border border-surface-line bg-white p-8 md:p-14 lg:grid-cols-2">
            <div>
              <span className="inline-flex items-center rounded-full bg-primary/15 px-4 py-1.5 text-xs font-semibold text-graphite">
                Teste grátis
              </span>
              <h2 className="mt-5 text-3xl font-semibold leading-[1.15] tracking-tight text-graphite md:text-4xl">
                Experimente a Lumina completa por 1 mês, sem pagar nada
              </h2>
              <p className="mt-4 text-base leading-relaxed text-graphite-500 md:text-lg">
                Ninguém deveria estudar no escuro. Peça seu acesso de teste e veja, na prática,
                como é estudar com direção.
              </p>

              <ul className="mt-6 flex flex-col gap-3">
                {INCLUDED.map((item) => (
                  <li key={item} className="flex items-start gap-3 text-sm text-graphite">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                    {item}
                  </li>
                ))}
              </ul>

              <a href={`${APP_URL}/teste-gratis`} className={buttonVariants({ size: "lg", className: "mt-8" })}>
                Quero meu teste grátis
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>

            <ol className="flex flex-col gap-4">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex gap-4 rounded-2xl bg-surface p-5">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-graphite text-primary">
                    <step.icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-graphite-500">Passo {i + 1}</p>
                    <h3 className="mt-1 font-semibold text-graphite">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-graphite-500">{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
