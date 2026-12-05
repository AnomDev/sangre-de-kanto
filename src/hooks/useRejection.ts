import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ERROR_MESSAGES, getPlacementError } from '../game/gameEngine.ts';
import type { GameState } from '../game/types.ts';

/** Cuánto se queda en pantalla el motivo por el que se ha rechazado una jugada (con el dedo no hay «pasar el ratón» que lo enseñe). */
const REJECTION_MS = 4000;

export interface Rejection {
  /** El motivo que se enseña ahora, o null. */
  readonly message: string | null;
  show(message: string): void;
  clear(): void;
}

/**
 * Un aviso temporal sobre una jugada que no se puede hacer. Desaparece solo a los 4 segundos y en cuanto cambia `resetKey` (otro turno u otra carta elegida).
 */
export function useRejection(resetKey: string): Rejection {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const stop = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const clear = useCallback(() => {
    stop();
    setMessage(null);
  }, [stop]);
  const show = useCallback(
    (text: string) => {
      stop();
      setMessage(text);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setMessage(null);
      }, REJECTION_MS);
    },
    [stop],
  );
  useEffect(() => clear, [resetKey, clear]);
  return useMemo(() => ({ message, show, clear }), [message, show, clear]);
}

/** El motivo, si jugar esa carta ahí es evolucionar y todavía no se puede (a Eevee le falta una carta del tipo de su evolución en su fila); null si no es ese caso. */
export function blockedEvolutionMessage(game: GameState, cardId: string, row: number, col: number): string | null {
  return getPlacementError(game, cardId, row, col) === 'EVOLUTION_BLOCKED' ? ERROR_MESSAGES.EVOLUTION_BLOCKED : null;
}
