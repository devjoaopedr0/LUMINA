import { AlertTriangle, Award, BookOpenCheck, BrainCircuit, CalendarDays, ClipboardCheck, Wallet, Clock3, Database, FileText, Flag, History, Layers, LayoutDashboard, Lightbulb, ListChecks, Moon, NotebookPen, Palette, PenLine, ScanLine, School, Sparkles, Target, TrendingUp, Trophy, UserRound, Users, type LucideIcon } from "lucide-react";
import type { NavRule } from "@/lib/navigation";

export interface NavItem extends NavRule {
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

/** Menu lateral, na ordem em que aparece. Quem vê o quê: lib/navigation.ts. */
export const NAV_ITEMS: NavItem[] = [
  { to: "/app", label: "Visão geral", icon: LayoutDashboard, end: true },
  { to: "/app/cronograma", label: "Cronograma", icon: CalendarDays },
  { to: "/app/metas", label: "Minhas metas", icon: Flag },
  { to: "/app/conquistas", label: "Nível e conquistas", icon: Trophy },
  { to: "/app/vespera", label: "Revisão de véspera", icon: Moon },
  { to: "/app/revisao-espacada", label: "Revisão espaçada", icon: Clock3 },
  { to: "/app/flashcards", label: "Flashcards", icon: Layers },
  { to: "/app/dominio", label: "Mapa de domínio", icon: BrainCircuit },
  { to: "/app/questoes", label: "Banco de questões", icon: Database },
  { to: "/app/caderno-de-erros", label: "Caderno de erros", icon: NotebookPen },
  { to: "/app/simulados", label: "Simulados", icon: BookOpenCheck },
  { to: "/app/listas/gerar", label: "Gerador de listas", icon: ListChecks },
  { to: "/app/provas/gerar", label: "Gerador de provas", icon: FileText },
  { to: "/app/turmas", label: "Turmas", icon: School, onlyWithClasses: true },
  { to: "/app/acompanhamento", label: "Acompanhamento", icon: TrendingUp },
  { to: "/app/grupos", label: "Grupos de estudo", icon: Users },
  { to: "/app/calculo-mental", label: "Cálculo mental", icon: Target },
  { to: "/app/redacoes", label: "Redações", icon: BookOpenCheck },
  { to: "/app/revisoes", label: "Revisões humanas", icon: ClipboardCheck },
  { to: "/app/redacoes/scanner", label: "Corrigir redação por foto", icon: ScanLine },
  { to: "/app/redacoes/modelos", label: "Modelos nota mil", icon: Award },
  { to: "/app/capturar-questao", label: "Capturar questão", icon: Sparkles },
  { to: "/app/capturar-questao/acervo", label: "Minhas questões", icon: BookOpenCheck },
  { to: "/app/gabarito-inteligente", label: "Gabarito Inteligente", icon: ClipboardCheck },
  { to: "/app/gabarito-scanner", label: "Scanner de gabarito", icon: FileText },
  { to: "/app/provas-antigas", label: "Provas anteriores", icon: History },
  { to: "/app/caderno-formulas", label: "Caderno de fórmulas", icon: Lightbulb },
  { to: "/app/caderno-repertorio", label: "Caderno de repertórios", icon: BookOpenCheck },
  { to: "/app/anotacoes", label: "Minhas anotações", icon: PenLine },
  { to: "/app/materiais", label: "Materiais da turma", icon: FileText, onlyWithClasses: true },
  { to: "/app/nivelamento", label: "Nivelamento", icon: Target },
  { to: "/app/relatorios", label: "Relatórios", icon: FileText },
  { to: "/app/comparar", label: "Evolução", icon: TrendingUp },
  { to: "/app/testes", label: "Pedidos de teste", icon: ClipboardCheck },
  { to: "/app/pagamentos", label: "Pagamentos por link", icon: Wallet },
  { to: "/app/custos-ia", label: "Custo da IA", icon: TrendingUp },
  { to: "/app/beta", label: "Beta: uso", icon: ClipboardCheck },
  { to: "/app/banco-multibancas", label: "Banco Multibancas", icon: Database },
  { to: "/app/grupos/denuncias", label: "Denúncias de grupos", icon: AlertTriangle },
  { to: "/app/minha-lumina", label: "Minha LUMINA", icon: Palette },
  { to: "/app/perfil", label: "Perfil e plano", icon: UserRound },
];
