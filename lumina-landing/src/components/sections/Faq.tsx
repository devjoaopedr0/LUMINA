import { Reveal } from "@/components/ui/Reveal";
import { Accordion } from "@/components/ui/Accordion";

const FAQ_ITEMS = [
  {
    question: "A Lumina é gratuita?",
    answer:
      "Para alunos, a Lumina é por assinatura: o Premium inclui cronograma, banco de questões, simulados ilimitados, 8 correções de redação por mês, 100 mensagens por dia para a LuminIA e flashcards gerados por IA, no plano anual, em 12 cobranças mensais no cartão, ou no mensal. Para escolas e cursinhos, o plano é sob consulta.",
  },
  {
    question: "Como funciona o scanner inteligente?",
    answer:
      "Você fotografa a prova ou o gabarito preenchido e a Lumina identifica as respostas automaticamente, corrige e já integra o resultado ao seu histórico de desempenho — sem digitação manual.",
  },
  {
    question: "A LuminIA substitui um professor?",
    answer:
      "Não, e ela não tenta. A LuminIA organiza e direciona seus estudos com base no seu próprio desempenho — quem ensina o conteúdo continua sendo seu professor ou cursinho.",
  },
  {
    question: "Professores e escolas podem usar a Lumina?",
    answer:
      "Sim. Professores usam a Lumina pela escola ou cursinho em que trabalham, com turmas, provas, correção e desempenho dos alunos. Para escolas e cursinhos, o plano é sob consulta, montado com a nossa equipe.",
  },
  {
    question: "Como a Lumina usa meus dados?",
    answer:
      "Usamos seus dados para fazer a plataforma funcionar e personalizar seus estudos. Não vendemos seus dados nem os usamos para publicidade de terceiros. Para corrigir redações e responder dúvidas, a LuminIA usa provedores de inteligência artificial, que recebem só o necessário para cada tarefa. Os detalhes estão na Política de Privacidade, no fim desta página.",
  },
  {
    question: "Posso cancelar quando quiser?",
    answer:
      "Pode. O mensal você cancela em \"Meu plano\" quando quiser, sem multa, e o que já foi pago vale até o fim do período. O anual é um compromisso de 12 cobranças mensais: se você cancelar no meio, elas continuam até a última e o plano só não renova. Nos dois, há reembolso integral nos 7 primeiros dias.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-18 bg-white pb-20 md:pb-28">
      <div className="mx-auto max-w-[900px] px-6">
        <Reveal>
          <h2 className="text-center text-4xl leading-[1.05] font-medium text-ink md:text-6xl">Ficou alguma dúvida?</h2>
        </Reveal>
        <div className="mt-10 md:mt-14">
          <Accordion items={FAQ_ITEMS} />
        </div>
      </div>
    </section>
  );
}
