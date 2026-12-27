import { Reveal } from "@/components/ui/Reveal";
import { Accordion } from "@/components/ui/Accordion";

const FAQ_ITEMS = [
  {
    question: "A Lumina é gratuita?",
    answer:
      "Sim. O plano Gratuito inclui cronograma, banco de questões, caderno de erros e revisão, com limites: 2 correções de redação e 2 simulados por mês e 10 mensagens por dia para a LuminIA, sem cartão de crédito. O Premium amplia esses limites (30 correções por mês, simulados ilimitados, 200 mensagens por dia e flashcards gerados por IA), no plano anual em até 12x no cartão ou no mensal. Alunos e professores podem pedir o teste grátis de 1 mês do Premium, sem cartão e sem cobrança no fim.",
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
      "Sim. Professores usam a gestão de turmas, o cartão-resposta e a correção sem custo, e cursinhos e escolas podem contratar uma licença institucional que estende o Premium a todos os alunos. Fale com a gente para montar a licença.",
  },
  {
    question: "Como a Lumina usa meus dados?",
    answer:
      "Usamos seus dados para fazer a plataforma funcionar e personalizar seus estudos. Não vendemos seus dados nem os usamos para publicidade de terceiros. Para corrigir redações e responder dúvidas, a LuminIA usa provedores de inteligência artificial, que recebem só o necessário para cada tarefa. Os detalhes estão na Política de Privacidade, no fim desta página.",
  },
  {
    question: "Posso cancelar quando quiser?",
    answer:
      "Pode. O mensal você cancela em \"Meu plano\" quando quiser, sem multa, e o que já foi pago vale até o fim do período. O anual não renova sozinho e tem reembolso integral se você cancelar nos 7 primeiros dias.",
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
