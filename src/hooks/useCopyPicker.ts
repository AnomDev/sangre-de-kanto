import { useCallback, useEffect, useMemo, useState } from 'react';
import { canTransform, getCopyTargets, getPlacementError } from '../game/gameEngine.ts';
import { posKey } from '../game/preview.ts';
import type { GameState, Position } from '../game/types.ts';

/** Una jugada de Ditto a medias: ya se ha elegido la casilla, falta elegir en qué carta del tablero se transforma. */
export interface CopyPending {
  readonly cardId: string;
  readonly cardName: string;
  readonly row: number;
  readonly col: number;
}

export interface CopyPicker {
  readonly pending: CopyPending | null;
  /** Casillas con una carta en las que Ditto puede transformarse (vacío si no hay una jugada pendiente). */
  readonly targets: ReadonlySet<string>;
  /** Pide jugar una carta en una casilla: si es Ditto y hay en qué transformarse, queda pendiente; si no, se juega ya. */
  play(cardId: string, row: number, col: number): void;
  /** Elige la carta del tablero en la que se transforma Ditto; ignora las casillas sin carta. */
  pick(row: number, col: number): void;
  /** Juega Ditto sin transformarlo. */
  playPlain(): void;
  cancel(): void;
}

const NO_TARGETS: ReadonlySet<string> = new Set<string>();

/** Si jugar esa carta ahí obliga a elegir antes en qué se transforma (es Ditto, la jugada es legal y hay alguna carta en el tablero). */
export function needsCopyChoice(game: GameState, cardId: string, row: number, col: number): boolean {
  if (getPlacementError(game, cardId, row, col) !== null) return false;
  const card = game.hands[game.current].find((item) => item.id === cardId);
  return card !== undefined && canTransform(card) && game.board[row][col].card === null && getCopyTargets(game.board).length > 0;
}

/**
 * La elección de carta de Ditto, común a la partida contra la IA y a la online. `submit` juega de verdad (con `copy` solo si se eligió una carta);
 * la jugada pendiente se descarta sola cuando avanza el turno.
 */
export function useCopyPicker(game: GameState, submit: (cardId: string, row: number, col: number, copy?: Position) => void): CopyPicker {
  const [pending, setPending] = useState<CopyPending | null>(null);

  useEffect(() => {
    setPending(null);
  }, [game.turn, game.status]);

  const targets = useMemo(() => (pending === null ? NO_TARGETS : new Set(getCopyTargets(game.board).map((target) => posKey(target.row, target.col)))), [game, pending]);

  const play = useCallback(
    (cardId: string, row: number, col: number) => {
      if (needsCopyChoice(game, cardId, row, col)) {
        const card = game.hands[game.current].find((item) => item.id === cardId);
        setPending({ cardId, cardName: card?.name ?? 'Ditto', row, col });
        return;
      }
      submit(cardId, row, col);
    },
    [game, submit],
  );

  const pick = useCallback(
    (row: number, col: number) => {
      if (pending === null || !targets.has(posKey(row, col))) return;
      setPending(null);
      submit(pending.cardId, pending.row, pending.col, { row, col });
    },
    [pending, targets, submit],
  );

  const playPlain = useCallback(() => {
    if (pending === null) return;
    setPending(null);
    submit(pending.cardId, pending.row, pending.col);
  }, [pending, submit]);

  const cancel = useCallback(() => setPending(null), []);

  return { pending, targets, play, pick, playPlain, cancel };
}
