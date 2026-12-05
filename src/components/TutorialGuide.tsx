import { useEffect, useRef } from 'react';
import oakUrl from './ProfesorOak.png';
import { t } from '../i18n/index.ts';

interface TutorialGuideProps {
  /** Lo que dice el Profesor en este paso. */
  readonly text: string;
  /** Este paso se cierra con «Siguiente» (en los demás avanza al hacer la jugada que pide). */
  readonly canAdvance: boolean;
  /** Último paso de la lección: en lugar de «Siguiente» se ofrece seguir con la siguiente lección o terminar. */
  readonly isEnd: boolean;
  /** Hay otra lección después de esta. */
  readonly hasNextLesson: boolean;
  /** El Profesor habla en un cuadro grande que tapa el tablero (si no, en una franja pequeña para poder jugar). */
  readonly modal: boolean;
  readonly lessonNumber: number;
  readonly lessonCount: number;
  /** Se ofrece la casilla «No volver a mostrar» (solo mientras el tutorial se abre solo al arrancar). */
  readonly askToHide: boolean;
  /** La casilla «No volver a mostrar» está marcada. */
  readonly hide: boolean;
  readonly onToggleHide: () => void;
  readonly onAdvance: () => void;
  readonly onNextLesson: () => void;
  readonly onFinish: () => void;
  readonly onSkip: () => void;
}

const BUTTON = 'rounded-lg font-extrabold focus:outline-none focus-visible:ring-2 focus-visible:ring-white';
const SKIP = 'rounded px-1.5 py-0.5 text-[0.7rem] font-semibold text-slate-400 underline-offset-2 hover:text-white hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-white';

/**
 * El Profesor Oak. Cuando tiene que explicar algo habla en un cuadro grande en medio de la pantalla (imposible no verlo) y hasta que se pulsa no se sigue; cuando hay que
 * jugar, se queda en una franja pequeña con la instrucción para dejar libre el tablero. «Saltar tutorial» está siempre a mano.
 */
export function TutorialGuide({ text, canAdvance, isEnd, hasNextLesson, modal, lessonNumber, lessonCount, askToHide, hide, onToggleHide, onAdvance, onNextLesson, onFinish, onSkip }: TutorialGuideProps) {
  const mainRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (modal) mainRef.current?.focus();
  }, [modal, text]);

  const lesson = t('Lección {n} de {total}', { n: lessonNumber, total: lessonCount });
  const skip = !isEnd && (
    <button type="button" data-tutorial-skip onClick={onSkip} className={SKIP}>
      {t('Saltar tutorial')}
    </button>
  );
  const hideBox = askToHide && !isEnd && (
    <label className="flex cursor-pointer items-center gap-1 text-[0.7rem] font-semibold text-slate-400 hover:text-white">
      <input type="checkbox" data-tutorial-hide checked={hide} onChange={onToggleHide} className="h-3.5 w-3.5 accent-amber-300" />
      {t('No volver a mostrar')}
    </label>
  );

  if (!modal) {
    return (
      <section data-tutorial aria-label={t('Tutorial del Profesor Oak')} className="flex w-full max-w-[var(--game-w)] shrink-0 items-end gap-2">
        <img data-tutorial-oak src={oakUrl} alt={t('Profesor Oak')} draggable={false} className="h-[4.5rem] w-auto shrink-0 select-none object-contain drop-shadow-lg [@media(min-height:760px)]:h-24" />
        <div className="min-w-0 flex-1 rounded-xl rounded-bl-sm border-2 border-amber-300/80 bg-slate-900/95 px-3 py-2 shadow-lg">
          <p className="text-[0.6rem] font-bold uppercase tracking-widest text-amber-300/80">{lesson}</p>
          <p data-tutorial-text role="status" aria-live="polite" className="text-[0.8rem] leading-snug text-slate-100 sm:text-sm">{text}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            {skip}
            {hideBox}
          </div>
        </div>
      </section>
    );
  }

  return (
    <div data-tutorial data-tutorial-modal role="dialog" aria-modal="true" aria-label={t('Tutorial del Profesor Oak')} className="animate-fade fixed inset-0 z-[60] flex items-center justify-center bg-black/65 p-3">
      <div className="animate-pop flex max-h-full w-full max-w-lg flex-col items-center gap-3 overflow-y-auto rounded-2xl border-4 border-amber-300 bg-slate-900 p-4 shadow-2xl sm:flex-row sm:items-center sm:gap-4 sm:p-5">
        <img data-tutorial-oak src={oakUrl} alt={t('Profesor Oak')} draggable={false} className="h-36 w-auto shrink-0 select-none object-contain drop-shadow-xl sm:h-56" />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <p className="text-[0.65rem] font-extrabold uppercase tracking-widest text-amber-300">{lesson}</p>
          <p data-tutorial-text role="status" aria-live="polite" className="text-base font-semibold leading-snug text-slate-50 sm:text-lg">{text}</p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {isEnd ? (
              <>
                {hasNextLesson && (
                  <button ref={mainRef} type="button" data-tutorial-next-lesson onClick={onNextLesson} className={`${BUTTON} bg-amber-300 px-4 py-2 text-sm text-amber-950 hover:bg-amber-200`}>
                    {t('Siguiente lección')}
                  </button>
                )}
                <button ref={hasNextLesson ? undefined : mainRef} type="button" data-tutorial-finish onClick={onFinish} className={`${BUTTON} px-4 py-2 text-sm ${hasNextLesson ? 'border border-slate-500 text-slate-200 hover:border-slate-300 hover:text-white' : 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400'}`}>
                  {hasNextLesson ? t('Terminar tutorial') : t('¡A jugar!')}
                </button>
              </>
            ) : (
              canAdvance && (
                <button ref={mainRef} type="button" data-tutorial-next onClick={onAdvance} className={`${BUTTON} bg-amber-300 px-5 py-2 text-sm text-amber-950 hover:bg-amber-200`}>
                  {t('Siguiente')}
                </button>
              )
            )}
          </div>
          {(skip || hideBox) && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-slate-700 pt-2">
              {skip}
              {hideBox}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
