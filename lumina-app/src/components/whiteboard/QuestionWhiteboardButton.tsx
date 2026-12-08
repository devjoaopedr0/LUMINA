import { useState } from 'react';
import { PenLine, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { WhiteboardPanel } from './WhiteboardPanel';

/**
 * "Quadro" na resolução da questão: abre o rascunho do aluno ao lado da
 * questão, sem sair dela. O quadro é um só por questão; a tentativa feita com
 * ele aberto fica ligada a ele, para consultar o raciocínio depois.
 */
export function QuestionWhiteboardButton({ questionId, attemptId }: { questionId: string; attemptId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <PenLine className="h-4 w-4" />{open ? 'Fechar quadro' : 'Quadro'}
      </Button>
      {open ? (
        <div role="dialog" aria-label="Quadro branco da questão" className="fixed inset-x-0 bottom-0 z-40 border-t border-surface-line bg-surface-card p-3 shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[min(720px,60vw)] sm:border-l sm:border-t-0">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold">Quadro da questão</p>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-1.5 hover:bg-white" aria-label="Fechar o quadro"><X className="h-4 w-4" /></button>
          </div>
          <WhiteboardPanel target={{ kind: 'QUESTION', questionId }} meta={{ attemptId }} height="min(70vh, calc(100vh - 120px))" />
        </div>
      ) : null}
    </>
  );
}
