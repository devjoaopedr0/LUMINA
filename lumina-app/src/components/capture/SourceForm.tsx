import { Info } from 'lucide-react';
import { isExamSource, SOURCE_OPTIONS, sourceOptionOf, type SourceDeclaration } from '@/lib/capture';

const input = 'w-full rounded-xl border border-surface-line bg-white px-3 py-2 text-sm';
const label = 'mb-1 block text-xs font-semibold text-graphite-600';
const intOrNull = (v: string) => (v.trim() && Number.isInteger(Number(v)) ? Number(v) : null);

/**
 * Origem informada pelo aluno. É sempre uma declaração: a LUMINA não
 * confirma e não põe selo oficial por causa dela.
 */
export function SourceForm({ value, onChange }: { value: SourceDeclaration | null; onChange: (v: SourceDeclaration) => void }) {
  const option = sourceOptionOf(value);
  const set = (patch: Partial<SourceDeclaration>) => onChange({ ...(value ?? { kind: 'UNKNOWN' }), ...patch });

  function choose(next: string) {
    const opt = SOURCE_OPTIONS.find((o) => o.value === next);
    if (!opt) return;
    onChange({
      kind: opt.kind,
      institution: opt.kind === 'ENEM' ? 'ENEM' : (opt.institution ?? (opt.kind === 'VESTIBULAR' && !SOURCE_OPTIONS.some((o) => o.institution === value?.institution) ? (value?.institution ?? '') : '')),
      year: value?.year ?? null,
      originalNumber: value?.originalNumber ?? null,
      details: value?.details ?? null,
    });
  }

  const kind = value?.kind;
  const exam = isExamSource(kind);

  return (
    <div className="flex flex-col gap-3">
      <label>
        <span className={label}>De onde é esta questão?</span>
        <select className={input} value={option} onChange={(e) => choose(e.target.value)}>
          <option value="" disabled>Escolha a origem</option>
          {SOURCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>

      {kind === 'VESTIBULAR' && option === 'VESTIBULAR' ? (
        <label>
          <span className={label}>Instituição ou banca</span>
          <input className={input} value={value?.institution ?? ''} onChange={(e) => set({ institution: e.target.value })} maxLength={120} placeholder="Ex.: UFPE" />
        </label>
      ) : null}

      {exam ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className={label}>Ano</span><input className={input} inputMode="numeric" value={value?.year ?? ''} onChange={(e) => set({ year: intOrNull(e.target.value) })} placeholder="2024" /></label>
          <label><span className={label}>Fase ou dia</span><input className={input} value={value?.phase ?? ''} onChange={(e) => set({ phase: e.target.value })} maxLength={60} placeholder="Ex.: 1ª fase, 2º dia" /></label>
          <label><span className={label}>Número da questão</span><input className={input} inputMode="numeric" value={value?.originalNumber ?? ''} onChange={(e) => set({ originalNumber: intOrNull(e.target.value) })} /></label>
          <label><span className={label}>Prova ou disciplina</span><input className={input} value={value?.subject ?? ''} onChange={(e) => set({ subject: e.target.value })} maxLength={120} placeholder="Ex.: Ciências da Natureza" /></label>
          <label><span className={label}>Caderno ou cor</span><input className={input} value={value?.booklet ?? ''} onChange={(e) => set({ booklet: e.target.value })} maxLength={60} placeholder="Ex.: Azul" /></label>
          <label><span className={label}>Link da prova (opcional)</span><input className={input} value={value?.sourceUrl ?? ''} onChange={(e) => set({ sourceUrl: e.target.value })} maxLength={500} placeholder="https://" /></label>
        </div>
      ) : null}

      {kind && !exam && kind !== 'UNKNOWN' ? (
        <label>
          <span className={label}>{kind === 'BOOK' ? 'Livro, autor, edição e página' : kind === 'HANDOUT' ? 'Apostila, sistema de ensino e página' : kind === 'SCHOOL' ? 'Escola, professor ou atividade' : kind === 'AUTHORED' ? 'Observações (opcional)' : 'Detalhes da origem'}</span>
          <input className={input} value={value?.details ?? ''} onChange={(e) => set({ details: e.target.value })} maxLength={300} />
        </label>
      ) : null}

      {kind === 'AUTHORED' ? (
        <div className="flex flex-col gap-2 text-sm">
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={Boolean(value?.authorshipDeclared)} onChange={(e) => set({ authorshipDeclared: e.target.checked })} />Escrevi esta questão e não copiei de livro, apostila ou outra fonte.</label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={Boolean(value?.licenseAccepted)} onChange={(e) => set({ licenseAccepted: e.target.checked })} />Se eu compartilhar, autorizo a LUMINA a publicar a questão para outros estudantes.</label>
        </div>
      ) : null}

      <p className="flex items-start gap-2 rounded-xl bg-surface-card p-3 text-xs text-graphite-500">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {kind === 'BOOK' || kind === 'HANDOUT' || kind === 'SCHOOL' || kind === 'OTHER' || kind === 'UNKNOWN'
          ? 'Questões desta origem ficam só no seu acervo particular: a LUMINA não tem autorização para distribuir o conteúdo.'
          : 'A origem que você informa aparece como “declarada pelo aluno”. A LUMINA não confirma nem coloca selo oficial por isso.'}
      </p>
    </div>
  );
}
