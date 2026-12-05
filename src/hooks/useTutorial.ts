import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { posKey } from '../game/preview.ts';
import {
  LESSON_ORDER,
  LESSON_STEPS,
  TUTORIAL_MODAL_DELAY_MS,
  TUTORIAL_RIVAL_DELAY_MS,
  buildLessonGame,
  isStepDone,
  stepNeedsPause,
  tutorialAllowed,
  tutorialContext,
  tutorialRivalMove,
} from '../game/tutorial.ts';
import type { LessonId, TutorialStep } from '../game/tutorial.ts';
import type { Card, GameState } from '../game/types.ts';
import { useDuel } from './useDuel.ts';
import type { Duel } from './useDuel.ts';
import { t } from '../i18n/index.ts';

/** Cuánto dura el aviso de «eso ahora no» antes de quitarse solo. */
const NUDGE_MS = 3500;
const NO_CELLS: ReadonlySet<string> = new Set<string>();
const NO_CARDS: ReadonlySet<string> = new Set<string>();

/** Por qué no se puede hacer eso ahora, según el paso en el que está el tutorial. */
function lockedMessage(step: TutorialStep): string {
  if (step.kind === 'play') return t('Ahora toca jugar la carta que te indica el Profesor Oak.');
  if (step.kind === 'rival') return t('Espera: es el turno de tu rival.');
  if (step.kind === 'pass') return t('Ahora toca pasar el turno: pulsa «Pasar turno».');
  return t('Escucha al Profesor Oak y pulsa «Siguiente».');
}

export interface TutorialApi {
  /** La partida de práctica, con la misma interfaz que una partida normal pero limitada a lo que pide el paso actual. */
  readonly duel: Duel;
  readonly lesson: LessonId;
  /** Número de la lección (1..`lessonCount`). */
  readonly lessonNumber: number;
  readonly lessonCount: number;
  readonly hasNextLesson: boolean;
  readonly step: TutorialStep;
  readonly index: number;
  /** Lo que dice el Profesor Oak ahora. */
  readonly text: string;
  /** El paso actual se cierra con el botón «Siguiente» (en los demás avanza al jugar). */
  readonly canAdvance: boolean;
  /** El paso habla pero conviene esperar un poco para abrir el cuadro grande: se acaba de jugar y el jugador tiene que ver el resultado. */
  readonly ready: boolean;
  /** Se terminó la lección básica: el tutorial cuenta como visto aunque el jugador no siga con las demás. */
  readonly basicsDone: boolean;
  readonly advance: () => void;
  /** Pasa a la siguiente lección (solo cuando se ha terminado la actual). */
  readonly nextLesson: () => void;
  /** Vuelve a empezar la lección actual desde el primer paso. */
  readonly restart: () => void;
  /** Cartas de la mano que se pueden jugar ahora (para atenuar las demás). */
  readonly playableCards: ReadonlySet<string>;
}

/**
 * Partida de práctica guiada por el Profesor Oak, dividida en lecciones (básica, evolución, Eevee y Ditto). Usa el mismo motor y la misma pantalla que una partida contra
 * la IA, pero con manos fijas, un rival que sigue un guion despacio y, en cada paso, solo la acción que toca. No cobra premios ni guarda estadísticas: la partida no sale de este hook.
 */
export function useTutorial(catalog: readonly Card[]): TutorialApi {
  const lessonRef = useRef<LessonId>('basics');
  const [lesson, setLesson] = useState<LessonId>('basics');
  const makeGame = useCallback((): GameState => {
    const game = buildLessonGame(lessonRef.current, catalog);
    if (game === null) throw new Error('El tutorial necesita las cartas de la Pokédex.');
    return game;
  }, [catalog]);
  const chooseAi = useCallback((game: GameState) => (lessonRef.current === 'basics' ? tutorialRivalMove(game) : null), []);
  const duel = useDuel(makeGame, 0, chooseAi, TUTORIAL_RIVAL_DELAY_MS);
  const { game, selectedId, activeCard, hoverCell, copyPending, evolutionPending, selectCard, chooseCard, hoverCard, playAt, playCardAt, passTurn, chooseEvolution, cancelCopy, restart: restartDuel } = duel;

  const steps = LESSON_STEPS[lesson];
  const lastIndex = steps.length - 1;
  const [index, setIndex] = useState(0);
  const [nudge, setNudge] = useState<string | null>(null);
  const [basicsDone, setBasicsDone] = useState(false);
  const [paused, setPaused] = useState<string | null>(null);
  const step = steps[Math.min(index, lastIndex)];
  const allowed = useMemo(() => tutorialAllowed(step), [step]);
  const move = allowed !== null && allowed !== 'pass' ? allowed : null;
  const stepKey = `${lesson}:${index}`;
  const needsPause = stepNeedsPause(steps, index);
  const ready = !needsPause || paused === stepKey;

  useEffect(() => {
    if (isStepDone(step, game)) setIndex((value) => Math.min(value + 1, lastIndex));
  }, [step, game, lastIndex]);

  useEffect(() => {
    if (lesson === 'basics' && step.kind === 'end') setBasicsDone(true);
  }, [lesson, step]);

  useEffect(() => {
    setNudge(null);
  }, [stepKey]);

  useEffect(() => {
    if (nudge === null) return undefined;
    const timer = window.setTimeout(() => setNudge(null), NUDGE_MS);
    return () => window.clearTimeout(timer);
  }, [nudge]);

  useEffect(() => {
    if (!needsPause) return undefined;
    const timer = window.setTimeout(() => setPaused(stepKey), TUTORIAL_MODAL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [needsPause, stepKey]);

  const wrongCell = useCallback((): string => t('Esa no es la casilla: juega la carta en la casilla marcada.'), []);

  const guardedSelect = useCallback(
    (cardId: string) => {
      if (move !== null && move.cardId === cardId) selectCard(cardId);
      else setNudge(lockedMessage(step));
    },
    [move, selectCard, step],
  );
  const guardedChoose = useCallback(
    (cardId: string) => {
      if (move !== null && move.cardId === cardId) chooseCard(cardId);
      else setNudge(lockedMessage(step));
    },
    [move, chooseCard, step],
  );
  const guardedHover = useCallback(
    (cardId: string | null) => {
      if (cardId === null || (move !== null && move.cardId === cardId)) hoverCard(cardId);
    },
    [move, hoverCard],
  );
  const guardedPlayAt = useCallback(
    (row: number, col: number) => {
      if (move === null) {
        setNudge(lockedMessage(step));
      } else if (copyPending !== null) {
        if (move.copy !== undefined && move.copy.row === row && move.copy.col === col) playAt(row, col);
        else setNudge(t('Elige la carta que te indica el Profesor Oak.'));
      } else if (evolutionPending !== null) {
        setNudge(t('Elige la forma que te indica el Profesor Oak.'));
      } else if (selectedId !== move.cardId) {
        setNudge(t('Primero elige la carta que te indica el Profesor Oak.'));
      } else if (row !== move.row || col !== move.col) {
        setNudge(wrongCell());
      } else {
        playAt(row, col);
      }
    },
    [move, copyPending, evolutionPending, selectedId, playAt, step, wrongCell],
  );
  const guardedPlayCardAt = useCallback(
    (cardId: string, row: number, col: number) => {
      if (move === null || move.cardId !== cardId) setNudge(lockedMessage(step));
      else if (row !== move.row || col !== move.col) setNudge(wrongCell());
      else playCardAt(cardId, row, col);
    },
    [move, playCardAt, step, wrongCell],
  );
  const guardedChooseEvolution = useCallback(
    (formId: string) => {
      if (move !== null && move.into === formId) chooseEvolution(formId);
      else setNudge(t('Esa no es la forma: elige la que te indica el Profesor Oak.'));
    },
    [move, chooseEvolution],
  );
  const guardedPlayPlain = useCallback(() => {
    setNudge(t('Ahora toca transformar a Ditto en la carta que te indica el Profesor Oak.'));
  }, []);
  const guardedPass = useCallback(() => {
    if (allowed === 'pass') passTurn();
    else setNudge(lockedMessage(step));
  }, [allowed, passTurn, step]);

  const validCells = useMemo(() => {
    if (move === null) return NO_CELLS;
    if (copyPending !== null) return move.copy === undefined ? NO_CELLS : new Set([posKey(move.copy.row, move.copy.col)]);
    return activeCard !== null && activeCard.id === move.cardId ? new Set([posKey(move.row, move.col)]) : NO_CELLS;
  }, [move, activeCard, copyPending]);
  const preview = move !== null && hoverCell !== null && validCells.has(posKey(hoverCell.row, hoverCell.col)) ? duel.preview : null;
  const playableCards = useMemo(() => (move === null ? NO_CARDS : new Set([move.cardId])), [move]);

  const restart = useCallback(() => {
    restartDuel();
    setIndex(0);
    setNudge(null);
  }, [restartDuel]);
  const advance = useCallback(() => {
    if (step.kind === 'say') setIndex((value) => Math.min(value + 1, lastIndex));
  }, [step, lastIndex]);
  const lessonPosition = LESSON_ORDER.indexOf(lesson);
  const upcoming = LESSON_ORDER[lessonPosition + 1];
  const nextLesson = useCallback(() => {
    if (upcoming === undefined || step.kind !== 'end') return;
    lessonRef.current = upcoming;
    setLesson(upcoming);
    setIndex(0);
    setNudge(null);
    restartDuel();
  }, [upcoming, step, restartDuel]);

  const guarded: Duel = {
    ...duel,
    validCells,
    preview,
    hint: nudge ?? duel.hint,
    selectCard: guardedSelect,
    chooseCard: guardedChoose,
    hoverCard: guardedHover,
    playAt: guardedPlayAt,
    playCardAt: guardedPlayCardAt,
    chooseEvolution: guardedChooseEvolution,
    playPlain: guardedPlayPlain,
    cancelCopy,
    passTurn: guardedPass,
  };
  return {
    duel: guarded,
    lesson,
    lessonNumber: lessonPosition + 1,
    lessonCount: LESSON_ORDER.length,
    hasNextLesson: upcoming !== undefined,
    step,
    index,
    text: step.text(tutorialContext(game)),
    canAdvance: step.kind === 'say',
    ready,
    basicsDone,
    advance,
    nextLesson,
    restart,
    playableCards,
  };
}
