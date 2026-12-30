import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AnswerText } from '@/components/question/QuestionStem';
import type { Flashcard } from '@/lib/api';
import { corDoPostIt, precisaDeResumo } from '@/lib/flashcards';
import { stemPreview, tidyStem } from '@/lib/question-text';
import { descreverVencimento } from '@/lib/review-queue';
import { cn } from '@/lib/utils';

/** LISTA: post-it no mural. FRENTE e VERSO: o mesmo papel, aberto na revisão. */
export type FaceDoPostIt = 'LISTA' | 'FRENTE' | 'VERSO';

function Texto({ card, text, className }: { card: Flashcard; text: string; className?: string }) {
  // Cartão do caderno de erros guarda o enunciado: pede a mesma arrumação da questão.
  const arrumado = useMemo(() => (card.sourceQuestionId ? tidyStem(text) : text), [card.sourceQuestionId, text]);
  return (
    // A rolagem é só para fórmula ou tabela mais larga que o papel.
    <div className={cn('overflow-x-auto py-1 text-graphite [overflow-wrap:anywhere]', className)}>
      <AnswerText questionId={card.sourceQuestionId ?? ''} text={arrumado} />
    </div>
  );
}

/** Flashcard com cara de post-it. As ações de cada tela entram como `children`, no pé do papel. */
export function FlashcardNote({
  card,
  face,
  destacado = false,
  children,
}: {
  card: Flashcard;
  face: FaceDoPostIt;
  destacado?: boolean;
  children: ReactNode;
}) {
  const papel = useRef<HTMLElement>(null);
  const resposta = useRef<HTMLDivElement>(null);
  const faceAnterior = useRef(face);

  // O botão clicado some quando o papel vira: o foco vai para o que apareceu.
  useEffect(() => {
    if (faceAnterior.current === face) return;
    faceAnterior.current = face;
    if (face === 'LISTA') {
      // Outro cartão pode ter acabado de abrir e já estar com o foco.
      if (document.activeElement === document.body) papel.current?.focus({ preventScroll: true });
      return;
    }
    const novo = face === 'VERSO' ? resposta.current : papel.current;
    novo?.focus({ preventScroll: true });
    // Papel mais alto que a tela: mostra o começo do que apareceu, não o fim.
    if ((papel.current?.offsetHeight ?? 0) > window.innerHeight) novo?.scrollIntoView({ block: 'start' });
    else papel.current?.scrollIntoView({ block: 'nearest' });
  }, [face]);

  const naLista = face === 'LISTA';
  return (
    <article
      ref={papel}
      id={`flashcard-${card.id}`}
      tabIndex={-1}
      aria-label={`Flashcard${card.subject ? ` de ${card.subject}` : ''}`}
      data-cor={corDoPostIt(card.subject)}
      className={cn(
        'postit flex h-full scroll-my-6 flex-col px-5 pb-7 pt-9',
        naLista ? 'postit-mural min-h-60' : 'mx-auto max-w-3xl sm:px-10 sm:pb-10',
        face === 'FRENTE' && 'min-h-72',
        face === 'VERSO' && 'postit-virar',
        destacado && 'postit-destacado',
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-graphite-500">
        <span className="font-bold text-graphite">{card.subject ?? 'Sem matéria'}</span>
        {card.topic ? <span>{card.topic}</span> : null}
        <span className={cn('ml-auto', card.due && 'font-bold text-graphite')}>{descreverVencimento(card.nextReviewAt)}</span>
      </div>

      {naLista ? (
        precisaDeResumo(card.front) ? (
          <p className="mt-3 line-clamp-7 font-display text-base font-medium leading-relaxed text-graphite [overflow-wrap:anywhere]">
            {stemPreview(card.front)}
          </p>
        ) : (
          <Texto card={card} text={card.front} className="mt-3 font-display text-base font-medium" />
        )
      ) : face === 'FRENTE' ? (
        <Texto card={card} text={card.front} className="my-auto pb-6 pt-6 font-display text-lg font-medium sm:text-xl" />
      ) : (
        <>
          <p className="mt-5 text-xs font-semibold text-graphite-500">Pergunta</p>
          <Texto card={card} text={card.front} className="text-sm" />
          <div ref={resposta} tabIndex={-1} className="mt-4 scroll-mt-6 border-t border-dashed border-graphite/30 pt-4 outline-none">
            <p className="text-xs font-semibold text-graphite-500">Resposta</p>
            <Texto card={card} text={card.back} className="mt-1 text-base sm:text-lg" />
          </div>
        </>
      )}

      <div className="mt-auto pt-5">{children}</div>
    </article>
  );
}
