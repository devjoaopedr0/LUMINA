import { cn } from "@/lib/utils";

/** Telas reais do app, com dados de exemplo (public/telas). */
export const SCREENS = {
  painel: "Painel do aluno com o próximo passo, tarefas do dia e sequência de estudos",
  cronograma: "Criação do cronograma com datas, dias da semana e tempo diário",
  questao: "Questão respondida com o gabarito comentado",
  redacao: "Correção de redação com nota estimada e nota por competência",
  chat: "Conversa com a LuminIA sobre uma dúvida de porcentagem",
} as const;

export type Screen = keyof typeof SCREENS;

export function PhoneFrame({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-[13%/6.3%] bg-ink p-[2.4%] shadow-[0_40px_80px_-24px_rgba(13,19,29,0.45)] ring-1 ring-white/10", className)}>
      <div className="relative aspect-[640/1385] overflow-hidden rounded-[11%/5.2%] bg-surface-card">{children}</div>
    </div>
  );
}

export function ScreenImage({ screen, eager = false }: { screen: Screen; eager?: boolean }) {
  return <img src={`/telas/${screen}.webp`} alt={SCREENS[screen]} width={640} height={1385} loading={eager ? "eager" : "lazy"} className="block h-full w-full object-cover object-top" />;
}

export function Phone({ screen, eager, className }: { screen: Screen; eager?: boolean; className?: string }) {
  return (
    <PhoneFrame className={className}>
      <ScreenImage screen={screen} eager={eager} />
    </PhoneFrame>
  );
}
