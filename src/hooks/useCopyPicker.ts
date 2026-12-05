import { useCallback, useEffect, useMemo, useState } from 'react';
import { canTransform, getCopyTargets, getPlacementError } from '../game/gameEngine.ts';
import { allowedEvolutions, isTypeBound } from '../game/evolution.ts';
import { posKey } from '../game/preview.ts';
import type { Card, GameState, Position } from '../game/types.ts';

/** Una jugada de Ditto a medias: ya se ha elegido la casilla, falta elegir en qué carta del tablero se transforma. */
export interface CopyPending {
  readonly cardId: string;
  readonly cardName: string;
  readonly row: number;
  readonly col: number;
}

/** Una evolución a medias: ya se ha elegido la casilla, falta elegir a cuál de sus formas evoluciona (Eevee, Tyrogue, Gloom...). */
export interface EvolutionPending {
  readonly cardId: string;
  readonly cardName: string;
  readonly row: number;
  readonly col: number;
  /** Las formas entre las que elegir, en orden de Pokédex. */
  readonly forms: readonly Card[];
  /** Se ofrecen menos formas de las que tiene (Eevee: solo las que tienen el tipo de alguna carta de su fila). */
  readonly restricted: boolean;
}

export interface CopyPicker {
  readonly pending: CopyPending | null;
  /** Evolución con varias formas posibles pendiente de elegir. */
  readonly evolution: EvolutionPending | null;
  /** Casillas con una carta de la fila de Ditto en las que puede transformarse (vacío si no hay una jugada pendiente). */
  readonly targets: ReadonlySet<string>;
  /** Pide jugar una carta en una casilla: si es Ditto y hay en qué transformarse, o es una evolución con varias formas, queda pendiente; si no, se juega ya. */
  play(cardId: string, row: number, col: number): void;
  /** Elige la carta de la fila de Ditto en la que se transforma; ignora las casillas sin carta o de otra fila. */
  pick(row: number, col: number): void;
  /** Elige la forma a la que evoluciona la carta pendiente (número de Pokédex como texto); ignora las que no son una de las opciones. */
  chooseForm(formId: string): void;
  /** Juega Ditto sin transformarlo. */
  playPlain(): void;
  /** Descarta la jugada pendiente (de Ditto o de evolución). */
  cancel(): void;
}

const NO_TARGETS: ReadonlySet<string> = new Set<string>();

/** Si jugar esa carta ahí obliga a elegir antes en qué se transforma (es Ditto, la jugada es legal y hay alguna carta en su misma fila). */
export function needsCopyChoice(game: GameState, cardId: string, row: number, col: number): boolean {
  if (getPlacementError(game, cardId, row, col) !== null) return false;
  const card = game.hands[game.current].find((item) => item.id === cardId);
  return card !== undefined && canTransform(card) && game.board[row][col].card === null && getCopyTargets(game.board, row).length > 0;
}

/**
 * Las formas entre las que hay que elegir si jugar esa carta ahí es una evolución con varias salidas permitidas; vacío si no hay nada que elegir (una sola forma o ninguna: si solo
 * una está permitida, el motor evoluciona a esa sin preguntar).
 */
export function evolutionChoices(game: GameState, cardId: string, row: number, col: number): readonly Card[] {
  if (getPlacementError(game, cardId, row, col) !== null) return [];
  const card = game.hands[game.current].find((item) => item.id === cardId);
  if (card === undefined || game.board[row][col].card === null) return [];
  const forms = allowedEvolutions(card, game.board, row, col);
  return forms.length > 1 ? forms : [];
}

/**
 * La elección de la partida a medias, común a la partida contra la IA y a la online: la carta de Ditto y la forma de una evolución con ramas. `submit` juega de
 * verdad (con `copy` solo si se eligió una carta e `into` solo si se eligió una forma); la jugada pendiente se descarta sola cuando avanza el turno.
 */
export function useCopyPicker(game: GameState, submit: (cardId: string, row: number, col: number, copy?: Position, into?: string) => void): CopyPicker {
  const [pending, setPending] = useState<CopyPending | null>(null);
  const [evolution, setEvolution] = useState<EvolutionPending | null>(null);

  useEffect(() => {
    setPending(null);
    setEvolution(null);
  }, [game.turn, game.status]);

  const targets = useMemo(() => (pending === null ? NO_TARGETS : new Set(getCopyTargets(game.board, pending.row).map((target) => posKey(target.row, target.col)))), [game, pending]);

  const play = useCallback(
    (cardId: string, row: number, col: number) => {
      const forms = evolutionChoices(game, cardId, row, col);
      if (forms.length > 0) {
        const card = game.hands[game.current].find((item) => item.id === cardId);
        setEvolution({ cardId, cardName: card?.name ?? '', row, col, forms, restricted: card !== undefined && isTypeBound(card) });
        return;
      }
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

  const chooseForm = useCallback(
    (formId: string) => {
      if (evolution === null || !evolution.forms.some((form) => form.id === formId)) return;
      setEvolution(null);
      submit(evolution.cardId, evolution.row, evolution.col, undefined, formId);
    },
    [evolution, submit],
  );

  const playPlain = useCallback(() => {
    if (pending === null) return;
    setPending(null);
    submit(pending.cardId, pending.row, pending.col);
  }, [pending, submit]);

  const cancel = useCallback(() => {
    setPending(null);
    setEvolution(null);
  }, []);

  return { pending, evolution, targets, play, pick, chooseForm, playPlain, cancel };
}
