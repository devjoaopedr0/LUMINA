import { cn } from "@/lib/utils";

/** Chamada curta com as duas barras inclinadas da marca. */
export function Kicker({ children, light = false, className }: { children: React.ReactNode; light?: boolean; className?: string }) {
  return (
    <p className={cn("flex items-center gap-3 text-sm font-semibold uppercase tracking-[0.08em]", light ? "text-primary" : "text-primary-800", className)}>
      <span aria-hidden className="flex gap-1">
        <span className="slant h-4 w-2 bg-primary" />
        <span className="slant h-4 w-2 bg-primary" />
      </span>
      {children}
    </p>
  );
}
