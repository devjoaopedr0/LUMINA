import { signupProgress } from '@/lib/signup-flow';

/** "Etapa 3 de 6: Plano e pagamento", com uma barra por etapa. */
export function SignupProgress({ position, total, label }: ReturnType<typeof signupProgress>) {
  return (
    <div className="mb-8">
      <p className="text-xs font-semibold text-graphite-500">
        Etapa {position} de {total}: <span className="text-graphite">{label}</span>
      </p>
      <div aria-hidden className="mt-2 flex gap-1.5">
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`h-1.5 flex-1 rounded-full ${i < position ? 'bg-primary' : 'bg-surface-line'}`} />
        ))}
      </div>
    </div>
  );
}
